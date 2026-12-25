import {
  createAutopilot,
  getLevel,
  TUNING,
  TAU,
  DEG,
  GRAVITY,
  offFullTurn,
  clamp,
} from "./roadster_engine.mjs";
import { runSimulation } from "./adapter.mjs";

export function runAutopilotBaseline(levelId, style) {
  const level = getLevel(levelId);
  const pilot = createAutopilot(level, style);
  const run = runSimulation(levelId, (car, _i, dt) => pilot(car, dt));
  return {
    agentId: `baseline_autopilot_${style}`,
    notes: `Upstream scripted autopilot (style="${style}") driven at exact 240 Hz fixed dt.`,
    run,
    params: { style },
  };
}

function computeSpin(remaining, rate, pitchAxis, brakeShare, settleDeg, settleRate, deadzone) {
  const dist = Math.abs(remaining);
  if (dist < settleDeg * DEG && Math.abs(rate) < settleRate) return 0;
  const brake = TUNING.spinAccel * brakeShare;
  const max = TUNING.spinMaxRate[pitchAxis ? "pitch" : "roll"];
  const curve = Math.sqrt(2 * brake * dist);
  const cmd =
    curve >= max
      ? Math.sign(remaining)
      : clamp((Math.sign(remaining) * curve - rate) * 4, -1, 1);
  const sCmd = pitchAxis ? -cmd : cmd;
  return sCmd === 0 ? 0 : Math.abs(sCmd) >= deadzone ? Math.sign(sCmd) : 0;
}

/**
 * Orientation-aware trajectory controller for BACKFLIP ("The Curl").
 * Combines runway run-up optimization, pitch-aligned upward cold-gas thrust,
 * multi-flip angular braking, and a minimum-gas 240 Hz suicide-burn landing.
 */
function makeBackflipDriver(cfg) {
  const targetAngle = TAU * cfg.turns;
  let phase = cfg.reverseTicks > 0 ? "reverse" : "approach";
  let revLeft = cfg.reverseTicks;
  let prevAngle = 0;
  let hasPrev = false;
  let burning = false;
  let spinReleased = false;
  let airTicks = 0;

  return (car, _tick, dt) => {
    const out = { throttle: 0, brake: 0, thrust: false, spin: 0 };
    const angle = car.trickPitch;
    const rate = hasPrev ? (angle - prevAngle) / dt : 0;
    prevAngle = angle;
    hasPrev = true;

    if (car.mode === "crashed" || phase === "done") return out;

    if (car.mode === "grounded") {
      if (phase === "air") {
        phase = "done";
        return out;
      }
      if (phase === "reverse") {
        if (revLeft > 0) {
          out.brake = 1;
          revLeft--;
        } else {
          phase = "approach";
        }
        return out;
      }
      if (car.onRamp || car.speed < cfg.targetSpeed) out.throttle = 1;
      else if (car.speed > cfg.targetSpeed + 1.0) out.brake = 1;
      return out;
    }

    phase = "air";
    airTicks++;

    if (!spinReleased) {
      const rem = targetAngle - angle;
      const s = computeSpin(rem, rate, true, cfg.brakeShare, cfg.settleDeg, cfg.settleRate, 0.35);
      if (s === 0 && Math.abs(rem) < cfg.settleDeg * DEG && Math.abs(rate) < cfg.settleRate) {
        spinReleased = true;
      }
      out.spin = s;
    }

    // Orientation-aware upward boost: only fire cold-gas jets when body +y points upward.
    const cosP = Math.cos(car.pitch);
    const upBoost =
      cfg.boost &&
      car.gas > cfg.reserveGas &&
      cosP >= cfg.boostMinCos &&
      airTicks < cfg.boostMaxTick &&
      car.heightAboveGround > 1.0;

    // Suicide-burn landing controller tuned for perfect grade (impact <= 4.0 m/s, angle <= 10°).
    const errUp = offFullTurn(car.pitch);
    let landBurn = false;
    const fall = -car.velocity.y;
    if (errUp <= cfg.thrustWindowDeg * DEG && fall > 0 && car.gas > 0) {
      const avail = TUNING.thrustAccel * Math.cos(errUp) - GRAVITY;
      if (avail > 0) {
        const vt = cfg.touchdownSpeed;
        const needed = (fall * fall - vt * vt) / (2 * Math.max(car.heightAboveGround, 0.05));
        landBurn = needed > avail * (burning ? cfg.burnOff : cfg.burnOn);
        burning = landBurn;
      }
    } else {
      burning = false;
    }

    out.thrust = Boolean(upBoost || landBurn);
    return out;
  };
}

/**
 * Orientation-aware trajectory controller for KICKFLIP ("The Lineup").
 * Balances lift-off burn duration, roll-axis spin timing, optional upright air boosts,
 * and minimum-gas 240 Hz suicide-burn landing past all 5 parked cars + stage.
 */
function makeKickflipDriver(cfg) {
  const targetAngle = TAU * cfg.turns * cfg.dir;
  let phase = "approach";
  let liftLeft = cfg.liftTicks;
  let prevAngle = 0;
  let hasPrev = false;
  let burning = false;
  let spinReleased = false;
  let airTicks = 0;

  return (car, _tick, dt) => {
    const out = { throttle: 0, brake: 0, thrust: false, spin: 0 };
    const angle = car.trickRoll;
    const rate = hasPrev ? (angle - prevAngle) / dt : 0;
    prevAngle = angle;
    hasPrev = true;

    if (car.mode === "crashed" || phase === "done") return out;

    if (car.mode === "grounded") {
      if (phase === "air") {
        phase = "done";
        return out;
      }
      if (phase === "approach") {
        if (car.speed < cfg.targetSpeed) out.throttle = 1;
        else if (car.speed > cfg.targetSpeed + 1.0) out.brake = 1;
        if (car.position.x >= cfg.liftX) phase = "lift";
      }
      if (phase === "lift") {
        out.throttle = car.speed < cfg.targetSpeed ? 1 : 0;
        out.thrust = true;
        liftLeft--;
      }
      return out;
    }

    airTicks++;
    if (phase === "lift" && liftLeft > 0 && car.gas > cfg.reserveGas) {
      out.thrust = true;
      liftLeft--;
    } else {
      phase = "air";
    }

    const canSpin =
      (!cfg.spinAfterLift || phase === "air") &&
      airTicks >= cfg.spinDelayTicks &&
      car.heightAboveGround >= cfg.spinMinHeight;

    if (!spinReleased && canSpin) {
      const rem = targetAngle - angle;
      const s = computeSpin(rem, rate, false, cfg.brakeShare, cfg.settleDeg, cfg.settleRate, 0.35);
      if (s === 0 && Math.abs(rem) < cfg.settleDeg * DEG && Math.abs(rate) < cfg.settleRate) {
        spinReleased = true;
      }
      out.spin = s;
    }

    const errUp = offFullTurn(car.roll);
    const upBoost =
      cfg.midBoost &&
      phase === "air" &&
      car.gas > cfg.reserveGas &&
      Math.cos(car.roll) >= cfg.boostMinCos &&
      car.velocity.y > cfg.boostMinVy &&
      car.heightAboveGround > 3.0;

    let landBurn = false;
    const fall = -car.velocity.y;
    if (errUp <= cfg.thrustWindowDeg * DEG && fall > 0 && car.gas > 0) {
      const avail = TUNING.thrustAccel * Math.cos(errUp) - GRAVITY;
      if (avail > 0) {
        const vt = cfg.touchdownSpeed;
        const needed = (fall * fall - vt * vt) / (2 * Math.max(car.heightAboveGround, 0.05));
        landBurn = needed > avail * (burning ? cfg.burnOff : cfg.burnOn);
        burning = landBurn;
      }
    } else {
      burning = false;
    }

    out.thrust = Boolean(out.thrust || upBoost || landBurn);
    return out;
  };
}

function scoreCandidate(run) {
  if (!run.land || !run.land.goalMet) return -1;
  return run.finalScore;
}

export function runTasBackflipSearch() {
  let best = null;
  let evaluated = 0;

  const evalCfg = (cfg, maxTicks = 240 * 40) => {
    evaluated++;
    const run = runSimulation("backflip", makeBackflipDriver(cfg), maxTicks);
    const s = scoreCandidate(run);
    if (s > (best ? best.score : -1)) {
      best = { score: s, cfg: { ...cfg }, run };
    }
    return s;
  };

  // Stage 1: Coarse sweep over runway run-up, target flips, and orientation-aware upward boost
  const base = {
    reverseTicks: 3360,
    targetSpeed: 70,
    turns: 4,
    brakeShare: 0.85,
    settleDeg: 17.5,
    settleRate: 2.4,
    boost: true,
    boostMinCos: 0.7,
    boostMaxTick: 2400,
    reserveGas: 0.35,
    thrustWindowDeg: 25,
    touchdownSpeed: 3.5,
    burnOn: 0.78,
    burnOff: 0.25,
  };

  for (const reverseTicks of [0, 1200, 2400, 3360, 4200, 5000]) {
    for (const turns of [3, 4, 5, 6]) {
      for (const boostMinCos of [0.3, 0.5, 0.7, 0.85, 0.95]) {
        for (const reserveGas of [0.05, 0.15, 0.25, 0.35, 0.45]) {
          evalCfg({ ...base, reverseTicks, turns, boostMinCos, reserveGas });
        }
      }
    }
  }

  // Stage 2: Coordinate descent polish at 240 Hz resolution
  let cur = { ...best.cfg };
  const steps = [
    ["turns", [-1, 1]],
    ["reverseTicks", [-600, 600, -240, 240, -60, 60, -12, 12]],
    ["boostMinCos", [-0.15, 0.15, -0.05, 0.05, -0.02, 0.02]],
    ["reserveGas", [-0.1, 0.1, -0.04, 0.04, -0.01, 0.01]],
    ["boostMaxTick", [-600, 600, -200, 200, -60, 60]],
    ["touchdownSpeed", [-0.4, 0.4, -0.15, 0.15, 3.85, 3.95]],
    ["burnOn", [-0.08, 0.08, -0.03, 0.03]],
    ["burnOff", [-0.12, 0.12, -0.04, 0.04]],
    ["settleDeg", [-5, 5, -2, 2]],
    ["settleRate", [-0.4, 0.4]],
    ["brakeShare", [-0.08, 0.08]],
  ];

  for (let pass = 0; pass < 3; pass++) {
    const startBest = best.score;
    for (const [k, deltas] of steps) {
      for (const d of deltas) {
        const next = { ...cur };
        if (k === "touchdownSpeed" && d > 2) next[k] = d;
        else next[k] = cur[k] + d;
        if (next.turns < 1 || next.turns > 10) continue;
        if (next.reverseTicks < 0 || next.reverseTicks > 5600) continue;
        if (next.boostMinCos < 0.0 || next.boostMinCos > 0.99) continue;
        if (next.reserveGas < 0.0 || next.reserveGas > 0.9) continue;
        if (next.boostMaxTick < 0 || next.boostMaxTick > 4000) continue;
        if (next.touchdownSpeed < 0.5 || next.touchdownSpeed > 3.98) continue;
        if (next.burnOn < 0.3 || next.burnOn > 1.05) continue;
        if (next.burnOff < 0.1 || next.burnOff > 0.9) continue;
        if (next.settleDeg < 5 || next.settleDeg > 35) continue;
        if (next.settleRate < 1.0 || next.settleRate > 4.5) continue;
        if (next.brakeShare < 0.5 || next.brakeShare > 1.0) continue;
        evalCfg(next);
      }
      cur = { ...best.cfg };
    }
    if (best.score === startBest) break;
  }

  const finalRun = runSimulation("backflip", makeBackflipDriver(best.cfg), 240 * 45);
  return {
    agentId: "tas_trajectory_search",
    notes: `Deterministic orientation-aware trajectory & 240 Hz landing-burn search (${evaluated} rollouts). reverseTicks=${best.cfg.reverseTicks}, speed=${best.cfg.targetSpeed} m/s, boostMinCos=${best.cfg.boostMinCos.toFixed(2)}, target=${best.cfg.turns} backflips.`,
    run: finalRun,
    params: best.cfg,
    evaluated,
  };
}

export function runTasKickflipSearch() {
  let best = null;
  let evaluated = 0;

  const evalCfg = (cfg, maxTicks = 240 * 25) => {
    evaluated++;
    const run = runSimulation("kickflip", makeKickflipDriver(cfg), maxTicks);
    const s = scoreCandidate(run);
    if (s > (best ? best.score : -1)) {
      best = { score: s, cfg: { ...cfg }, run };
    }
    return s;
  };

  // Stage 1: Coarse sweep over liftTicks, target flips, speed, spin timing, and spin direction
  const base = {
    dir: -1,
    targetSpeed: 12,
    liftX: -42,
    liftTicks: 290,
    spinAfterLift: false,
    spinDelayTicks: 10,
    spinMinHeight: 3.5,
    brakeShare: 0.85,
    settleDeg: 14,
    settleRate: 2.6,
    midBoost: false,
    boostMinCos: 0.9,
    boostMinVy: -4,
    reserveGas: 0.02,
    thrustWindowDeg: 25,
    touchdownSpeed: 3.7,
    burnOn: 0.75,
    burnOff: 0.2,
  };

  for (const dir of [-1, 1]) {
    for (const turns of [3, 4, 5, 6]) {
      for (const liftTicks of [220, 260, 285, 310, 340, 380]) {
        for (const targetSpeed of [10, 14, 18, 22, 26]) {
          for (const spinAfterLift of [false, true]) {
            evalCfg({ ...base, dir, turns, liftTicks, targetSpeed, spinAfterLift });
          }
        }
      }
    }
  }

  // Stage 2: Sweep liftX, spinMinHeight, reserveGas, and mid-air upright boost
  const seed2 = best ? { ...best.cfg } : { ...base };
  for (const turns of [seed2.turns, seed2.turns + 1, seed2.turns + 2]) {
    for (const liftTicks of [seed2.liftTicks - 30, seed2.liftTicks - 10, seed2.liftTicks, seed2.liftTicks + 15, seed2.liftTicks + 35]) {
      for (const spinMinHeight of [1.5, 2.5, 3.5, 5.0]) {
        for (const reserveGas of [0.0, 0.05, 0.15]) {
          for (const midBoost of [false, true]) {
            if (liftTicks < 60 || liftTicks > 480) continue;
            evalCfg({ ...seed2, turns, liftTicks, spinMinHeight, reserveGas, midBoost, boostMinCos: 0.85 });
          }
        }
      }
    }
  }

  // Stage 3: Coordinate descent polish at 240 Hz resolution
  let cur = { ...best.cfg };
  const steps = [
    ["turns", [-1, 1]],
    ["liftTicks", [-30, 30, -10, 10, -3, 3, -1, 1]],
    ["targetSpeed", [-4, 4, -1.5, 1.5, -0.5, 0.5]],
    ["liftX", [-6, 6, -2, 2]],
    ["spinMinHeight", [-1.0, 1.0, -0.3, 0.3]],
    ["spinDelayTicks", [-10, 10, -3, 3]],
    ["reserveGas", [-0.08, 0.08, -0.02, 0.02]],
    ["boostMinCos", [-0.15, 0.15, -0.05, 0.05]],
    ["boostMinVy", [-6, 6, -2, 2]],
    ["touchdownSpeed", [-0.4, 0.4, -0.15, 0.15, 3.85, 3.95]],
    ["burnOn", [-0.08, 0.08, -0.03, 0.03]],
    ["burnOff", [-0.12, 0.12, -0.04, 0.04]],
    ["settleDeg", [-5, 5, -2, 2]],
    ["settleRate", [-0.5, 0.5]],
    ["brakeShare", [-0.08, 0.08]],
  ];

  for (let pass = 0; pass < 3; pass++) {
    const startBest = best.score;
    for (const [k, deltas] of steps) {
      for (const d of deltas) {
        const next = { ...cur };
        if (k === "touchdownSpeed" && d > 2) next[k] = d;
        else next[k] = cur[k] + d;
        if (next.turns < 1 || next.turns > 8) continue;
        if (next.liftTicks < 40 || next.liftTicks > 500) continue;
        if (next.targetSpeed < 5 || next.targetSpeed > 45) continue;
        if (next.liftX < -60 || next.liftX > -8) continue;
        if (next.spinMinHeight < 0 || next.spinMinHeight > 10) continue;
        if (next.spinDelayTicks < 0 || next.spinDelayTicks > 120) continue;
        if (next.reserveGas < 0 || next.reserveGas > 0.8) continue;
        if (next.boostMinCos < 0.3 || next.boostMinCos > 0.99) continue;
        if (next.boostMinVy < -25 || next.boostMinVy > 25) continue;
        if (next.touchdownSpeed < 0.5 || next.touchdownSpeed > 3.98) continue;
        if (next.burnOn < 0.3 || next.burnOn > 1.05) continue;
        if (next.burnOff < 0.1 || next.burnOff > 0.9) continue;
        if (next.settleDeg < 5 || next.settleDeg > 35) continue;
        if (next.settleRate < 1.0 || next.settleRate > 5.0) continue;
        if (next.brakeShare < 0.5 || next.brakeShare > 1.0) continue;
        evalCfg(next);
      }
      cur = { ...best.cfg };
    }
    if (best.score === startBest) break;
  }

  const finalRun = runSimulation("kickflip", makeKickflipDriver(best.cfg), 240 * 25);
  return {
    agentId: "tas_trajectory_search",
    notes: `Deterministic orientation-aware trajectory & 240 Hz landing-burn search (${evaluated} rollouts). dir=${best.cfg.dir === -1 ? "kickflip" : "heelflip"}, liftTicks=${best.cfg.liftTicks}, speed=${best.cfg.targetSpeed} m/s, midBoost=${best.cfg.midBoost}, target=${best.cfg.turns} turns.`,
    run: finalRun,
    params: best.cfg,
    evaluated,
  };
}
