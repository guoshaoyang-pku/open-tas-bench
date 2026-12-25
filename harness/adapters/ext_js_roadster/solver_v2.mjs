import fs from "node:fs";
import path from "node:path";
import {
  runSimulation,
  buildReplayJson,
  MAX_TICKS,
} from "./adapter.mjs";
import {
  TAU,
  DEG,
  offFullTurn,
} from "./roadster_engine.mjs";

const RUNS_DIR = "/tmp/open-tas-bench/submissions/runs";

function makeKickflipV2Driver(cfg) {
  const dir = cfg.dir ?? -1;
  const target = TAU * cfg.turns * dir;
  let phase = "approach";
  let spun = false;
  let airT = 0;
  let burning = false;

  return (car) => {
    const out = { throttle: 0, brake: 0, thrust: false, spin: 0 };
    if (car.mode === "crashed" || phase === "done") return out;

    if (car.mode === "grounded") {
      if (phase === "air") {
        phase = "done";
        return out;
      }
      if (phase === "approach") {
        if (car.speed < cfg.targetSpeed) out.throttle = 1;
        else if (car.speed > cfg.targetSpeed + 0.5) out.brake = 1;
        if (car.position.x >= cfg.liftX) phase = "lift";
      }
      if (phase === "lift") {
        out.throttle = car.speed < cfg.targetSpeed ? 1 : 0;
        out.thrust = true;
      }
      return out;
    }

    phase = "air";
    airT++;

    if (!spun && airT >= cfg.spinDelay) {
      if (Math.abs(target - car.trickRoll) <= cfg.releaseRad) spun = true;
      else out.spin = dir;
    }

    if (
      car.gas > cfg.reserveGas &&
      Math.cos(car.roll) >= cfg.upCos &&
      airT < cfg.upMaxT
    ) {
      out.thrust = true;
    }

    const errUp = offFullTurn(car.roll);
    if (
      !burning &&
      car.velocity.y < 0 &&
      car.heightAboveGround <= cfg.hBurn &&
      errUp <= cfg.landDeg * DEG &&
      car.gas > 0
    ) {
      burning = true;
    }
    if (burning && car.gas > 0) {
      if (-car.velocity.y <= cfg.stopVy && car.heightAboveGround < cfg.stopCutH) {
        burning = false;
      } else {
        out.thrust = true;
      }
    }
    return out;
  };
}

function makeBackflipV2Driver(cfg) {
  const target = TAU * cfg.turns;
  let phase = cfg.reverseTicks > 0 ? "reverse" : "approach";
  let revLeft = cfg.reverseTicks;
  let spun = false;
  let airT = 0;
  let burning = false;

  return (car) => {
    const out = { throttle: 0, brake: 0, thrust: false, spin: 0 };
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
      out.throttle = 1;
      return out;
    }

    phase = "air";
    airT++;

    if (!spun) {
      if (target - car.trickPitch <= cfg.releaseRad) spun = true;
      else out.spin = -1;
    }

    if (
      car.gas > cfg.reserveGas &&
      Math.cos(car.pitch) >= cfg.boostMinCos &&
      airT < cfg.boostMaxT &&
      car.heightAboveGround > 1.0
    ) {
      out.thrust = true;
    }

    const errUp = offFullTurn(car.pitch);
    if (
      !burning &&
      car.velocity.y < 0 &&
      car.heightAboveGround <= cfg.hBurn &&
      errUp <= cfg.landDeg * DEG &&
      car.gas > 0
    ) {
      burning = true;
    }
    if (burning && car.gas > 0) {
      if (-car.velocity.y <= cfg.stopVy && car.heightAboveGround < cfg.stopCutH) {
        burning = false;
      } else {
        out.thrust = true;
      }
    }
    return out;
  };
}

function searchKickflip() {
  let evaluated = 0;
  let best = null;
  let bestPerf = null;

  const evalCfg = (cfg) => {
    evaluated++;
    const run = runSimulation("kickflip", makeKickflipV2Driver(cfg), 240 * 25);
    if (!run.land || !run.land.goalMet) return -1;
    const s = run.finalScore;
    if (!best || s > best.score) best = { score: s, cfg: { ...cfg }, run };
    if (run.stats.grade === "perfect" && (!bestPerf || s > bestPerf.score)) {
      bestPerf = { score: s, cfg: { ...cfg }, run };
    }
    return s;
  };

  // Stage 1: wide grid including lower upCos (0.50..0.85) and turns 4 & 5
  for (const turns of [4, 5]) {
    for (const reserveGas of [0.32, 0.36, 0.39, 0.42, 0.45]) {
      for (const upCos of [0.50, 0.60, 0.68, 0.74, 0.80, 0.86]) {
        for (const spinDelay of [0, 60, 100, 130, 160, 190, 220]) {
          for (const hBurn of [7.5, 9.0, 10.5, 12.0, 13.5]) {
            evalCfg({
              dir: -1,
              turns,
              targetSpeed: 10,
              liftX: -42,
              spinDelay,
              releaseRad: 0.45,
              reserveGas,
              upCos,
              upMaxT: 1400,
              hBurn,
              landDeg: 35,
              stopVy: 3.9,
              stopCutH: 2.0,
            });
          }
        }
      }
    }
  }

  let cur = bestPerf ? { ...bestPerf.cfg } : { ...best.cfg };
  const steps = [
    ["reserveGas", [-0.04, 0.04, -0.02, 0.02, -0.01, 0.01, -0.004, 0.004]],
    ["upCos", [-0.1, 0.1, -0.04, 0.04, -0.02, 0.02, -0.01, 0.01]],
    ["spinDelay", [-30, 30, -15, 15, -6, 6, -2, 2]],
    ["hBurn", [-2.0, 2.0, -0.8, 0.8, -0.3, 0.3, -0.1, 0.1, -0.03, 0.03]],
    ["releaseRad", [-0.25, 0.25, -0.1, 0.1, -0.04, 0.04]],
    ["targetSpeed", [-3, 3, -1, 1, -0.5, 0.5]],
    ["liftX", [-6, 6, -2, 2]],
    ["upMaxT", [-400, 400, -150, 150]],
    ["stopVy", [-0.25, 0.25, -0.08, 0.08, -0.03, 0.03]],
    ["stopCutH", [-0.8, 0.8, -0.3, 0.3]],
  ];

  for (let pass = 0; pass < 5; pass++) {
    const startBest = best.score;
    for (const [k, deltas] of steps) {
      for (const d of deltas) {
        const next = { ...cur, [k]: cur[k] + d };
        if (next.reserveGas < 0.0 || next.reserveGas > 0.7) continue;
        if (next.upCos < 0.2 || next.upCos > 0.99) continue;
        if (next.spinDelay < 0 || next.spinDelay > 400) continue;
        if (next.hBurn < 1.0 || next.hBurn > 28.0) continue;
        if (next.releaseRad < 0.08 || next.releaseRad > 1.55) continue;
        if (next.targetSpeed < 5 || next.targetSpeed > 25) continue;
        if (next.liftX < -55 || next.liftX > -20) continue;
        if (next.upMaxT < 100 || next.upMaxT > 2000) continue;
        if (next.stopVy < 1.0 || next.stopVy > 3.98) continue;
        if (next.stopCutH < 0.2 || next.stopCutH > 5.0) continue;
        evalCfg(next);
      }
      cur = { ...best.cfg };
    }
    if (best.score === startBest) break;
  }

  evalCfg({ ...best.cfg, dir: 1 });
  return { best, evaluated };
}

function searchBackflip() {
  let evaluated = 0;
  let best = null;

  const evalCfg = (cfg) => {
    evaluated++;
    const run = runSimulation("backflip", makeBackflipV2Driver(cfg), MAX_TICKS);
    if (!run.land || !run.land.goalMet) return -1;
    const s = run.finalScore;
    if (!best || s > best.score) best = { score: s, cfg: { ...cfg }, run };
    return s;
  };

  // Wide sweep around high reverseTicks and lower/higher boostMinCos
  for (const reverseTicks of [4000, 4600, 5200, 5800, 5980]) {
    for (const boostMinCos of [0.25, 0.35, 0.45, 0.55, 0.65, 0.75]) {
      for (const reserveGas of [0.38, 0.44, 0.48, 0.52, 0.56]) {
        for (const hBurn of [12, 15, 18, 21, 24]) {
          evalCfg({
            reverseTicks,
            turns: 5,
            releaseRad: 0.45,
            reserveGas,
            boostMinCos,
            boostMaxT: 3200,
            hBurn,
            landDeg: 35,
            stopVy: 3.85,
            stopCutH: 2.0,
          });
        }
      }
    }
  }

  const steps = [
    ["reverseTicks", [-300, 300, -120, 120, -40, 40, -10, 10, -2, 2]],
    ["reserveGas", [-0.06, 0.06, -0.025, 0.025, -0.01, 0.01, -0.004, 0.004]],
    ["boostMinCos", [-0.15, 0.15, -0.06, 0.06, -0.02, 0.02, -0.01, 0.01]],
    ["hBurn", [-3.0, 3.0, -1.0, 1.0, -0.3, 0.3, -0.1, 0.1, -0.03, 0.03]],
    ["releaseRad", [-0.25, 0.25, -0.1, 0.1, -0.04, 0.04]],
    ["boostMaxT", [-800, 800, -250, 250]],
    ["stopVy", [-0.3, 0.3, -0.1, 0.1, -0.04, 0.04]],
    ["stopCutH", [-0.8, 0.8, -0.3, 0.3]],
  ];

  let cur = { ...best.cfg };
  for (let pass = 0; pass < 5; pass++) {
    const startBest = best.score;
    for (const [k, deltas] of steps) {
      for (const d of deltas) {
        const next = { ...cur, [k]: cur[k] + d };
        if (next.reverseTicks < 0 || next.reverseTicks > 6200) continue;
        if (next.reserveGas < 0.0 || next.reserveGas > 0.7) continue;
        if (next.boostMinCos < 0.0 || next.boostMinCos > 0.98) continue;
        if (next.hBurn < 2.0 || next.hBurn > 34.0) continue;
        if (next.releaseRad < 0.08 || next.releaseRad > 1.55) continue;
        if (next.boostMaxT < 400 || next.boostMaxT > 4500) continue;
        if (next.stopVy < 1.0 || next.stopVy > 3.99) continue;
        if (next.stopCutH < 0.2 || next.stopCutH > 5.0) continue;
        evalCfg(next);
      }
      cur = { ...best.cfg };
    }
    if (best.score === startBest) break;
  }

  return { best, evaluated };
}

function saveResult(levelId, outFile, res) {
  const { best, evaluated } = res;
  const cfg = best.cfg;
  const replay = buildReplayJson({
    levelId,
    agentId: "tas_v2",
    rngSeed: 0,
    run: best.run,
    notes:
      levelId === "kickflip"
        ? `Deterministic v2 orientation-aware pulsing-boost & bang-bang suicide-burn 240 Hz search (${evaluated} rollouts). dir=${cfg.dir === -1 ? "kickflip" : "heelflip"}, turns=${cfg.turns}, spinDelay=${cfg.spinDelay}, upCos=${cfg.upCos.toFixed(2)}, reserveGas=${cfg.reserveGas.toFixed(3)}, hBurn=${cfg.hBurn.toFixed(2)}.`
        : `Deterministic v2 runway-maximization, orientation-aware boost & bang-bang suicide-burn 240 Hz search (${evaluated} rollouts). reverseTicks=${cfg.reverseTicks}, turns=${cfg.turns}, boostMinCos=${cfg.boostMinCos.toFixed(2)}, reserveGas=${cfg.reserveGas.toFixed(3)}, hBurn=${cfg.hBurn.toFixed(2)}.`,
  });
  const outPath = path.join(RUNS_DIR, outFile);
  fs.writeFileSync(outPath, JSON.stringify(replay, null, 2) + "\n", "utf8");
  const st = replay.extra;
  console.log(
    JSON.stringify({
      file: outFile,
      level_id: levelId,
      final_score: replay.final_score,
      grade: st.grade,
      trick_name: st.trickName,
      goal_met: st.goalMet,
      crashes: st.crashes,
      impact_speed: st.impactSpeed,
      angle_error_deg: st.angleErrorDeg,
      air_time_s: st.airTimeS,
      max_height_m: st.maxHeightM,
      distance_m: st.distanceM,
      gas_left: st.gasLeft,
      top_speed_mps: st.topSpeedMps,
      ticks: replay.frames_or_moves,
      determinism_hash: replay.determinism_hash,
      actions_sha256: st.actions_sha256,
      verified_double_run: replay.verified_double_run,
      evaluated_rollouts: evaluated,
      score_breakdown: st.scoreBreakdown,
      params: cfg,
    })
  );
}

const t0 = Date.now();
const kf = searchKickflip();
saveResult("kickflip", "ext_js_roadster_kickflip_tas_v2_seed0.json", kf);
const bf = searchBackflip();
saveResult("backflip", "ext_js_roadster_backflip_tas_v2_seed0.json", bf);
console.log(`TOTAL_ELAPSED_MS=${Date.now() - t0}`);
