/**
 * Baseline vs Fuel/Time-Optimal Precision Landing TAS Solver
 * for ext_js_asteroidal_lander (benburrill/asteroidal-lander @ 27b6a87d55e0, MIT)
 *
 * Physics insight from src/ship.js:
 *  - Stopping and restarting the main engine resets throttle to 0 and incurs
 *    a ~2x ullage fuel penalty: fuel -= (2 - throttle) * 3e-5 * fmul * dt.
 *  - Therefore, a fuel-optimal TAS minimizes engine ignitions:
 *      (1) Single continuous retrograde deorbit burn to hit a ballistic arc over the cool-spot pad
 *      (2) Zero-fuel coast while slewing upright/retrograde
 *      (3) Single continuous braking / suicide burn to arrest descent right above the pad
 *      (4) Minimal terminal soft-touchdown aligning forward.dot(norm) > 0.99, speed < 0.0002, |omega| < 6e-7
 */

import fs from "node:fs";
import path from "node:path";
import {
  UPSTREAM_SHA,
  TICK_RATE_HZ,
  DT_MS,
  loadUpstream,
  AsteroidalLanderEnv,
  normalizeAngle,
} from "./adapter.mjs";

const GAME_ID = "ext_js_asteroidal_lander";
const OUT_RUNS_DIR = process.env.OUT_RUNS_DIR || "/tmp/open-tas-bench/submissions/runs";
const OUT_SUMMARY = process.env.OUT_SUMMARY || "/tmp/open-tas-bench/harness/adapters/ext_js_asteroidal_lander/summary.json";

function attitudeAction(theta, omega, targetTheta, thrustTorque, deadbandTheta = 0.006, deadbandOmega = 4.5e-7) {
  const err = normalizeAngle(targetTheta - theta);
  if (Math.abs(err) < deadbandTheta && Math.abs(omega) < deadbandOmega) return "N";
  const brakingDist = (omega * omega) / (2 * thrustTorque);
  if (Math.abs(err) < deadbandTheta) return Math.abs(omega) > deadbandOmega ? "D" : "N";
  if (err * omega > 0 && brakingDist >= Math.abs(err) * 0.94) {
    return omega > 0 ? "L" : "R";
  }
  return err > 0 ? "R" : "L";
}

function combineAction(rot, thrust) {
  if (!thrust) return rot;
  if (rot === "L") return "UL";
  if (rot === "R") return "UR";
  if (rot === "D") return "UD";
  return "U";
}

// Baseline 1: No-op orbital coast
function runNoop(up, seed, maxTicks = 2400) {
  const env = new AsteroidalLanderEnv(up, { seed, maxTicks });
  const actions = [];
  for (let t = 0; t < maxTicks; t++) {
    actions.push("N");
    if (env.step("N").done) break;
  }
  return { actions, env };
}

// Baseline 2: Untargeted retrograde PD heuristic (simple arcade autopilot)
function runRetroPD(up, seed, maxTicks = 4000) {
  const env = new AsteroidalLanderEnv(up, { seed, maxTicks });
  const actions = [];
  const torque = env.ship.thrustTorque;
  for (let t = 0; t < maxTicks; t++) {
    const s = env.ship;
    const vmag = s.vel.mag();
    const alt = s.getAltitude(env.asteroid);
    const outNorm = s.pos.unit();
    const outAngle = Math.atan2(outNorm.y, outNorm.x);
    let targetTheta = outAngle;
    let thrust = false;
    if (vmag > 0.015 && alt > 80) {
      targetTheta = Math.atan2(-s.vel.y, -s.vel.x);
      thrust = Math.abs(normalizeAngle(targetTheta - s.theta)) < 0.35;
    } else {
      const vRad = s.vel.dot(outNorm);
      thrust = Math.abs(normalizeAngle(targetTheta - s.theta)) < 0.25 && vRad < -0.004;
    }
    const rot = attitudeAction(s.theta, s.omega, targetTheta, torque, 0.015, 5e-7);
    const code = combineAction(rot, thrust);
    actions.push(code);
    if (env.step(code).done) break;
  }
  return { actions, env };
}

/**
 * Multi-phase ballistic deorbit -> zero-fuel coast -> suicide burn -> soft cool-spot touchdown
 */
function simulateTAS(up, seed, padIdx, params, maxTicks = 6000) {
  const {
    deorbitDuration,   // ticks of continuous retrograde burn once aligned
    brakeFactor,       // safety multiplier on suicide-burn stopping distance
    termAlt,           // altitude above pad surface (leg plane) to enter terminal upright landing
    latGain,           // proportional lateral velocity targeting gain
    descendCap,        // target vertical descent speed in terminal phase (units/ms)
    padBiasX,          // slight target offset along pad tangent (units)
    brakeLatThresh,    // lateral speed threshold to trigger mid-course correction
    deorbitPitch,      // pitch offset from pure retrograde (rad)
  } = params;

  const env = new AsteroidalLanderEnv(up, { seed, maxTicks });
  const pad = env.asteroid.getCoolPadInfo(padIdx);
  const n = pad.norm;
  const tHat = new up.Vec2(-n.y, n.x);
  const padAngle = Math.atan2(n.y, n.x);
  // Ship legs extend to x = -38 in body frame
  const targetPoint = pad.mid.add(n.mul(38.0)).add(tHat.mul(padBiasX));
  const torque = env.ship.thrustTorque;
  const aMax = env.ship.thrustForce;

  const actions = [];
  let phase = "slew_deorbit";
  let burnTicks = 0;
  let brakeStarted = false;
  let minDistToPad = Infinity;
  let maxContactSpeed = 0;

  for (let tick = 0; tick < maxTicks; tick++) {
    const s = env.ship;
    const rel = s.pos.sub(targetPoint);
    const h = rel.dot(n);
    const xLat = rel.dot(tHat);
    const vRad = s.vel.dot(n);
    const vTan = s.vel.dot(tHat);
    const dist = Math.hypot(h, xLat);
    if (dist < minDistToPad) minDistToPad = dist;
    const rMag = s.pos.mag();
    const gCur = env.asteroid.grav / (rMag * rMag);
    const aNetUp = Math.max(1e-5, aMax - gCur);

    let targetTheta = padAngle;
    let thrust = false;
    let dbTheta = 0.008;
    let dbOmega = 4.5e-7;

    if (phase === "slew_deorbit") {
      // Point retrograde (plus optional pitch bias) before igniting main engine
      targetTheta = normalizeAngle(Math.atan2(-s.vel.y, -s.vel.x) + deorbitPitch);
      const err = Math.abs(normalizeAngle(targetTheta - s.theta));
      if (err < 0.05 && Math.abs(s.omega) < 3e-5) {
        phase = "deorbit";
      }
      if (deorbitDuration <= 0) phase = "coast";
    } else if (phase === "deorbit") {
      // Single continuous retrograde burn
      targetTheta = normalizeAngle(Math.atan2(-s.vel.y, -s.vel.x) + deorbitPitch);
      thrust = true;
      burnTicks++;
      if (burnTicks >= deorbitDuration) {
        phase = "coast";
      }
    } else if (phase === "coast") {
      // Zero-fuel ballistic fall while pre-aligning toward retrograde/braking attitude
      const vmag = s.vel.mag();
      const stopDist = (vRad < 0 ? (vRad * vRad) / (2 * aNetUp) : 0) + Math.abs(vRad) * 600;
      const tanStopDist = (vTan * vTan) / (2 * aMax) + Math.abs(vTan) * 500;
      const altSurf = s.getAltitude(env.asteroid);

      // Steer orientation toward combined velocity-kill vector
      if (vmag > 0.005) {
        const retro = Math.atan2(-s.vel.y, -s.vel.x);
        // Clamp orientation near upward hemisphere once descending steeply
        targetTheta = h < 600 ? padAngle : retro;
      } else {
        targetTheta = padAngle;
      }

      // Trigger suicide burn when stopping distance approaches altitude
      const needBurn =
        (vRad < -0.008 && Math.min(Math.max(0, h), altSurf) <= stopDist * brakeFactor + termAlt) ||
        (altSurf < 260 && vRad < -0.015) ||
        (Math.abs(vTan) > brakeLatThresh && h < 700 && Math.abs(xLat) > 25 && h <= Math.max(stopDist, tanStopDist) * 1.4);

      if (needBurn) {
        phase = "brake";
        brakeStarted = true;
      } else if (h <= termAlt && Math.abs(vRad) < 0.015) {
        phase = "terminal";
      }
    } else if (phase === "brake") {
      // Continuous braking vector aiming to null BOTH vRad and vTan right over pad!
      const hSafe = Math.max(10, h);
      const vTanDes = Math.max(-0.04, Math.min(0.04, -xLat * latGain));
      const vRadDes = -Math.min(0.18, Math.sqrt(2 * aNetUp * Math.max(0, h - 18) / (brakeFactor * 1.15)) + descendCap);

      const errTan = vTanDes - vTan;
      const errRad = vRadDes - vRad;
      const dvMag = Math.hypot(errTan, errRad);

      if (env.contactTicks > 0 || (h <= termAlt && Math.abs(vRad) < 0.018 && Math.abs(vTan) < 0.018)) {
        phase = "terminal";
      } else if (dvMag < 0.003 && h > termAlt + 40 && vRad > -0.025) {
        // Re-enter brief coast only if velocity is already well-matched
        phase = "coast";
      } else {
        // Convert desired dv in (tHat, n) frame to world thrust direction
        const desiredLocalX = errTan;
        const desiredLocalY = Math.max(0.004, errRad + gCur * 450);
        const tilt = Math.max(-1.05, Math.min(1.05, Math.atan2(desiredLocalX, desiredLocalY)));
        targetTheta = normalizeAngle(padAngle + tilt);
        const errAng = Math.abs(normalizeAngle(targetTheta - s.theta));
        // Keep burning continuously once aligned to avoid ullage restarts
        thrust = errAng < 0.35 && (errRad > -0.001 || Math.abs(errTan) > 0.003);
        if (vRad > 0.008 && h > 100) thrust = false;
      }
    }

    if (phase === "terminal") {
      dbTheta = 0.003;
      dbOmega = 3.0e-7;
      // Compute gentle upright landing descent
      const vTanDes = Math.max(-0.010, Math.min(0.010, -xLat * 0.00025));
      const vRadDes = h > 25 ? -0.004 : h > 6 ? -0.0015 : -0.00015;
      const errTan = vTanDes - vTan;
      const errRad = vRadDes - vRad;

      // Very small tilt allowed while still well above pad to recenter over cool spot
      let tilt = 0;
      if (h > 10 && Math.abs(errTan) > 0.0012) {
        tilt = Math.max(-0.12, Math.min(0.12, errTan * 10));
      } else if (env.contactTicks > 0) {
        tilt = 0;
      }
      targetTheta = normalizeAngle(padAngle + tilt);
      const errAng = Math.abs(normalizeAngle(targetTheta - s.theta));

      if (env.contactTicks > 0) {
        // Resting on pad — keep upright and kill omega/residual drift cleanly
        thrust = false;
        targetTheta = padAngle;
      } else {
        thrust = errAng < 0.12 && vRad < 0.002 && (errRad > 0.00015 || (vRad < vRadDes - 0.0002 && h < 50));
      }
    }

    const rot = attitudeAction(s.theta, s.omega, targetTheta, torque, dbTheta, dbOmega);
    const code = combineAction(rot, thrust);
    actions.push(code);
    const st = env.step(code);
    if (env.maxImpactDeltaV > maxContactSpeed) maxContactSpeed = env.maxImpactDeltaV;
    if (st.done) break;
  }

  return { actions, env, minDistToPad, padIdx };
}

function optimizeTAS(up, seed) {
  const probe = new AsteroidalLanderEnv(up, { seed });
  const pads = probe.asteroid.cool
    .map((idx) => probe.asteroid.getCoolPadInfo(idx))
    .map((p) => {
      let dAng = p.angle - (-Math.PI / 2);
      while (dAng < 0) dAng += 2 * Math.PI;
      return { ...p, dAng };
    })
    .sort((a, b) => a.dAng - b.dAng);

  // Try the 3 closest downrange pads and refine the best candidate per pad
  const candidatePads = pads.slice(0, 3);
  let best = null;

  function scoreRun(res) {
    const e = res.env;
    if (e.landed && e.landedCool && e.damage === 0) {
      return 1e7 + e.ship.fuel * 1e6 - e.ticks * 0.5 - Math.max(0, e.maxImpactDeltaV - 0.01) * 2e5;
    }
    let s = 0;
    if (!e.crashed) s += 100000;
    if (e.contactTicks > 0 && !e.crashed) {
      s += 500000;
      if (e.landedCool) s += 200000;
    }
    s -= res.minDistToPad * 40;
    s -= e.maxImpactDeltaV * 2e6;
    s += e.ship.fuel * 10000;
    return s;
  }

  for (const pad of candidatePads) {
    for (const deorbitDuration of [120, 180, 220, 240, 280, 320, 340, 360]) {
      for (const brakeFactor of [1.15, 1.4, 1.75]) {
        for (const deorbitPitch of [-0.12, 0.0, 0.06, 0.12]) {
          const p = {
            deorbitDuration,
            brakeFactor,
            termAlt: 80,
            latGain: 0.00025,
            descendCap: 0.0025,
            padBiasX: 0,
            brakeLatThresh: 0.03,
            deorbitPitch,
          };
          const res = simulateTAS(up, seed, pad.idx, p, 6000);
          const sc = scoreRun(res);
          if (!best || sc > best.score) {
            best = { score: sc, params: p, padIdx: pad.idx, res };
          }
        }
      }
    }
  }

  // Coordinate refinement around best candidate
  const refinement = [
    ["deorbitDuration", [25, 12, 5, 2]],
    ["brakeFactor", [0.15, 0.08, 0.04, 0.02]],
    ["deorbitPitch", [0.06, 0.03, 0.015, 0.005]],
    ["termAlt", [25, 12, 6]],
    ["latGain", [0.0001, 0.00005]],
    ["descendCap", [0.001, 0.0005]],
    ["padBiasX", [15, 8, 4]],
  ];

  for (let round = 0; round < 4; round++) {
    let improved = false;
    for (const [key, deltas] of refinement) {
      const delta = deltas[Math.min(round, deltas.length - 1)];
      for (const sign of [-1, 1]) {
        const cand = { ...best.params };
        cand[key] = cand[key] + sign * delta;
        if (key === "deorbitDuration") cand[key] = Math.max(0, Math.round(cand[key]));
        if (key === "brakeFactor") cand[key] = Math.max(0.9, Math.min(3.5, cand[key]));
        if (key === "termAlt") cand[key] = Math.max(20, Math.min(250, cand[key]));
        if (key === "latGain") cand[key] = Math.max(0.00005, Math.min(0.001, cand[key]));
        if (key === "descendCap") cand[key] = Math.max(0.0005, Math.min(0.01, cand[key]));
        if (key === "padBiasX") cand[key] = Math.max(-45, Math.min(45, cand[key]));
        const res = simulateTAS(up, seed, best.padIdx, cand, 6000);
        const sc = scoreRun(res);
        if (sc > best.score) {
          best = { score: sc, params: cand, padIdx: best.padIdx, res };
          improved = true;
        }
      }
    }
    if (!improved) break;
  }

  return best;
}

function buildReplayJSON({ agentId, levelId, seed, actions, verify1, verify2, notes, extra }) {
  if (verify1.determinism_hash !== verify2.determinism_hash) {
    throw new Error(`NON-DETERMINISM DETECTED: ${verify1.determinism_hash} vs ${verify2.determinism_hash}`);
  }
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: UPSTREAM_SHA,
    level_id: levelId,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: verify1.landed && verify1.damage === 0 ? Math.round(verify1.remaining_fuel_pct * 100) : 0,
    frames_or_moves: verify1.ticks,
    metric_label: "fuel_remaining_pct",
    higher_is_better: true,
    determinism_hash: verify1.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: { ...verify1, ...extra },
  };
}

async function main() {
  const up = await loadUpstream();
  fs.mkdirSync(OUT_RUNS_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(OUT_SUMMARY), { recursive: true });

  const results = [];

  // 1. Noop baseline
  {
    const seed = 42;
    const { actions } = runNoop(up, seed, 2400);
    const v1 = new AsteroidalLanderEnv(up, { seed, maxTicks: 2400 }).replay(actions);
    const v2 = new AsteroidalLanderEnv(up, { seed, maxTicks: 2400 }).replay(actions);
    const rec = buildReplayJSON({
      agentId: "baseline_noop",
      levelId: "asteroidal_lander_cool_spot",
      seed,
      actions,
      verify1: v1,
      verify2: v2,
      notes: `outcome=${v1.outcome}, remaining_fuel=${v1.remaining_fuel_pct}%, impact_velocity=${v1.impact_velocity}, damage=${v1.damage}`,
      extra: { policy: "noop_orbital_coast" },
    });
    const outPath = path.join(OUT_RUNS_DIR, `${GAME_ID}_baseline_noop_seed${seed}.json`);
    fs.writeFileSync(outPath, JSON.stringify(rec, null, 2) + "\n");
    results.push({ file: path.basename(outPath), ...v1, agent_id: rec.agent_id, seed, bit_exact: v1.determinism_hash === v2.determinism_hash });
    console.log("NOOP seed=42:", JSON.stringify(v1));
  }

  // 2. Retrograde PD baseline
  {
    const seed = 42;
    const { actions } = runRetroPD(up, seed, 4000);
    const v1 = new AsteroidalLanderEnv(up, { seed, maxTicks: 4000 }).replay(actions);
    const v2 = new AsteroidalLanderEnv(up, { seed, maxTicks: 4000 }).replay(actions);
    const rec = buildReplayJSON({
      agentId: "baseline_retro_pd",
      levelId: "asteroidal_lander_cool_spot",
      seed,
      actions,
      verify1: v1,
      verify2: v2,
      notes: `outcome=${v1.outcome}, remaining_fuel=${v1.remaining_fuel_pct}%, impact_velocity=${v1.impact_velocity}, damage=${v1.damage}`,
      extra: { policy: "retrograde_pd_untargeted" },
    });
    const outPath = path.join(OUT_RUNS_DIR, `${GAME_ID}_baseline_retro_pd_seed${seed}.json`);
    fs.writeFileSync(outPath, JSON.stringify(rec, null, 2) + "\n");
    results.push({ file: path.basename(outPath), ...v1, agent_id: rec.agent_id, seed, bit_exact: v1.determinism_hash === v2.determinism_hash });
    console.log("RETRO_PD seed=42:", JSON.stringify(v1));
  }

  // 3. Fuel/time-optimal TAS solver (seed 42 & seed 99)
  for (const seed of [42, 99]) {
    const t0 = Date.now();
    const best = optimizeTAS(up, seed);
    const elapsedMs = Date.now() - t0;
    const actions = best.res.actions;
    const v1 = new AsteroidalLanderEnv(up, { seed, maxTicks: 6000 }).replay(actions);
    const v2 = new AsteroidalLanderEnv(up, { seed, maxTicks: 6000 }).replay(actions);
    const rec = buildReplayJSON({
      agentId: "tas_traj_opt_mpc",
      levelId: "asteroidal_lander_cool_spot",
      seed,
      actions,
      verify1: v1,
      verify2: v2,
      notes: `outcome=${v1.outcome}, pad=${v1.pad_idx}, remaining_fuel=${v1.remaining_fuel_pct}%, impact_velocity=${v1.impact_velocity}, damage=${v1.damage}`,
      extra: {
        policy: "two_burn_suicide_mpc",
        target_pad_idx: best.padIdx,
        min_dist_to_pad: +best.res.minDistToPad.toFixed(4),
        search_params: best.params,
        search_time_ms: elapsedMs,
      },
    });
    const outPath = path.join(OUT_RUNS_DIR, `${GAME_ID}_tas_fuel_opt_seed${seed}.json`);
    fs.writeFileSync(outPath, JSON.stringify(rec, null, 2) + "\n");
    results.push({ file: path.basename(outPath), ...v1, agent_id: rec.agent_id, seed, search_time_ms: elapsedMs, bit_exact: v1.determinism_hash === v2.determinism_hash });
    console.log(`TAS seed=${seed} (${elapsedMs}ms, target_pad=${best.padIdx}, min_dist=${best.res.minDistToPad.toFixed(1)}, params=${JSON.stringify(best.params)}):`, JSON.stringify(v1));
  }

  const summary = {
    game_id: GAME_ID,
    upstream_repo: "benburrill/asteroidal-lander",
    commit_sha: UPSTREAM_SHA,
    license: "MIT",
    tick_rate_hz: TICK_RATE_HZ,
    dt_ms: DT_MS,
    generated_at: new Date().toISOString(),
    results,
  };
  fs.writeFileSync(OUT_SUMMARY, JSON.stringify(summary, null, 2) + "\n");
  console.log("=== SUMMARY WRITTEN ===", OUT_SUMMARY);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
