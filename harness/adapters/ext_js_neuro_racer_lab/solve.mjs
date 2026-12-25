import fs from "node:fs";
import path from "node:path";
import {
  COMMIT_SHA,
  TICK_RATE_HZ,
  TRACK_NAMES,
  createAdapter,
} from "./adapter.mjs";

const OUT_DIR = process.env.OUT_DIR || "/tmp/otb_neuro_racer_lab/runs";
const GAME_ID = "ext_js_neuro_racer_lab";

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function minSensor(car) {
  let m = Number.POSITIVE_INFINITY;
  for (let i = 0; i < car.sensors.length; i += 1) {
    if (car.sensors[i] < m) m = car.sensors[i];
  }
  return m;
}

/**
 * Curvature-aware grip-limited target speed and steering rollout policy.
 * Used for safety verification during MPC lookahead and as a strong baseline reference.
 */
function rolloutPolicy(adapter, trackInfo, car, lookAheadScale = 1.0, speedScale = 0.96, steerGain = 2.6) {
  const { index } = trackInfo;
  const { MAX_SPEED, LATERAL_ACCEL_LIMIT, maxYawRate } = adapter.sim;

  const d0 = car.rawProgress;
  const la = (68 + car.speed * 13.5) * lookAheadScale;
  const pNear = adapter.trackIdx.poseAtTrackDistance(index, d0 + la);
  const pMid = adapter.trackIdx.poseAtTrackDistance(index, d0 + la * 1.9);
  const pFar = adapter.trackIdx.poseAtTrackDistance(index, d0 + la * 3.1);

  const desiredHeading = Math.atan2(pNear.y - car.y, pNear.x - car.x);
  const headingErr = wrapAngle(desiredHeading - car.angle);
  const yawCap = Math.max(0.015, maxYawRate(Math.max(1.5, car.speed)));
  let steer = Math.max(-1, Math.min(1, (headingErr / yawCap) * (steerGain / 4.0)));

  // Estimate upcoming peak curvature from near/mid/far poses
  const turn1 = Math.abs(wrapAngle(pMid.angle - pNear.angle));
  const turn2 = Math.abs(wrapAngle(pFar.angle - pMid.angle));
  const curv1 = turn1 / Math.max(1, la * 0.9);
  const curv2 = turn2 / Math.max(1, la * 1.2);
  const maxCurv = Math.max(curv1, curv2 * 0.85, Math.abs(headingErr) / Math.max(30, la));
  const vLimit = Math.min(
    MAX_SPEED,
    (maxCurv > 1e-4 ? Math.sqrt(LATERAL_ACCEL_LIMIT / maxCurv) : MAX_SPEED) * speedScale,
  );

  // Use sensor fan to gently bias away from nearby walls
  const sL = car.sensors[1];
  const sR = car.sensors[3];
  const wallDiff = (sR - sL) / 260;
  if (Math.min(car.sensors[0], car.sensors[1], car.sensors[3], car.sensors[4]) < 42) {
    steer = Math.max(-1, Math.min(1, steer + wallDiff * 0.45));
  }

  let throttle = 1.0;
  if (car.speed > vLimit + 0.55) {
    throttle = -1.0;
  } else if (car.speed > vLimit + 0.15) {
    throttle = -0.35;
  } else if (car.speed > vLimit - 0.25) {
    throttle = 0.2;
  }

  return [adapter.quantize(steer), adapter.quantize(throttle)];
}

function runFullThrottleBaseline(adapter, trackInfo, maxTicks = 1200) {
  const car = adapter.createCarState(trackInfo, 0);
  const flat = [];
  for (let t = 0; t < maxTicks && car.alive; t += 1) {
    adapter.stepControlQ(trackInfo, car, 0, 127, false);
    flat.push(0, 127);
  }
  return flat;
}

function runCenterlinePolicy(adapter, trackInfo, maxTicks = 3000, speedScale = 0.92) {
  const car = adapter.createCarState(trackInfo, 0);
  const flat = [];
  for (let t = 0; t < maxTicks && car.alive; t += 1) {
    const [sQ, tQ] = rolloutPolicy(adapter, trackInfo, car, 1.0, speedScale, 2.8);
    adapter.stepControlQ(trackInfo, car, sQ, tQ, false);
    flat.push(sQ, tQ);
  }
  return flat;
}

function runMpcBeamTas(adapter, trackInfo, maxTicks = 2400) {
  const CHUNK = 4;
  const ROLLOUT_TICKS = 48;
  const STEER_CANDS = [-127, -96, -64, -32, 0, 32, 64, 96, 127];
  const THROTTLE_CANDS = [127, 48, -32, -127];
  const safeClearance = Math.max(adapter.sim.CAR_RADIUS * 3.0, trackInfo.track.width * 0.12);

  const car = adapter.createCarState(trackInfo, 0);
  const flat = [];

  for (let t = 0; t < maxTicks && car.alive; t += CHUNK) {
    const [baseSQ, baseTQ] = rolloutPolicy(adapter, trackInfo, car, 1.0, 0.96, 2.8);
    // Build compact high-value candidate set anchored around the policy
    const cands = [];
    const seen = new Set();
    const pushCand = (sQ, tQ) => {
      const k = `${sQ},${tQ}`;
      if (!seen.has(k)) {
        seen.add(k);
        cands.push([sQ, tQ]);
      }
    };
    pushCand(baseSQ, baseTQ);
    pushCand(baseSQ, 127);
    for (const sQ of STEER_CANDS) {
      if (Math.abs(sQ - baseSQ) <= 96 || sQ === -127 || sQ === 127 || sQ === 0) {
        for (const tQ of THROTTLE_CANDS) {
          pushCand(sQ, tQ);
        }
      }
    }

    let bestCand = [baseSQ, baseTQ];
    let bestScore = Number.NEGATIVE_INFINITY;

    for (const [sQ, tQ] of cands) {
      const probe = adapter.cloneCar(car);
      let crashed = false;
      let completed = false;
      let wallPen = 0;

      for (let k = 0; k < CHUNK && probe.alive; k += 1) {
        adapter.stepControlQ(trackInfo, probe, sQ, tQ, false);
        const cMin = minSensor(probe);
        if (cMin < safeClearance) wallPen += (safeClearance - cMin) * 0.35;
      }
      if (probe.outcome === "crashed" || probe.outcome === "stagnant") {
        continue;
      }
      if (probe.outcome === "lap") {
        completed = true;
      }

      // Safety rollout check using grip-limited follower
      let rolloutEnd = probe;
      if (!completed) {
        const ro = adapter.cloneCar(probe);
        for (let k = 0; k < ROLLOUT_TICKS && ro.alive; k += 1) {
          const [rs, rt] = rolloutPolicy(adapter, trackInfo, ro, 1.0, 0.90, 2.8);
          adapter.stepControlQ(trackInfo, ro, rs, rt, false);
          const cMin = minSensor(ro);
          if (cMin < safeClearance * 0.75) wallPen += (safeClearance * 0.75 - cMin) * 0.2;
        }
        if (ro.outcome === "crashed" || ro.outcome === "stagnant") {
          crashed = true;
        }
        if (ro.outcome === "lap") {
          completed = true;
        }
        rolloutEnd = ro;
      }

      const progressGain = rolloutEnd.bestProgress - car.bestProgress;
      let score =
        progressGain +
        probe.speed * 2.2 -
        wallPen +
        (completed ? 5000 - rolloutEnd.age * 2 : 0) -
        (crashed ? 10000 : 0);

      if (score > bestScore) {
        bestScore = score;
        bestCand = [sQ, tQ];
      }
    }

    for (let k = 0; k < CHUNK && car.alive; k += 1) {
      adapter.stepControlQ(trackInfo, car, bestCand[0], bestCand[1], false);
      flat.push(bestCand[0], bestCand[1]);
    }
  }

  return flat;
}

function evalLapTicks(adapter, trackInfo, flat, cutoffTicks) {
  const car = adapter.createCarState(trackInfo, 0);
  const limit = Math.min(flat.length / 2, cutoffTicks);
  for (let t = 0; t < limit && car.alive; t += 1) {
    adapter.stepControlQ(trackInfo, car, flat[t * 2], flat[t * 2 + 1], false);
  }
  if (car.outcome === "lap" && car.lapTicks !== null) {
    return car.lapTicks;
  }
  return null;
}

/**
 * Local trajectory optimization (time-optimal coordinate descent) on a completed lap tape.
 * Only accepts mutations that strictly reduce lapTicks while keeping 0 crashes.
 */
function optimizeLapTape(adapter, trackInfo, initialFlat) {
  let best = initialFlat.slice();
  let bestTicks = evalLapTicks(adapter, trackInfo, best, best.length / 2);
  if (bestTicks === null) {
    return { flat: best, lapTicks: null, improvements: 0 };
  }
  best = best.slice(0, bestTicks * 2);
  let improvements = 0;

  // Pass 1: greedy throttle boost & braking trim across progressively smaller windows
  for (const win of [16, 8, 4]) {
    let improved = true;
    while (improved) {
      improved = false;
      for (let start = 0; start < bestTicks; start += Math.max(2, Math.floor(win / 2))) {
        const end = Math.min(bestTicks, start + win);
        let hasNonMax = false;
        for (let t = start; t < end; t += 1) {
          if (best[t * 2 + 1] < 127) {
            hasNonMax = true;
            break;
          }
        }
        if (!hasNonMax) continue;

        const cand = best.slice();
        for (let t = start; t < end; t += 1) {
          cand[t * 2 + 1] = 127;
        }
        const nt = evalLapTicks(adapter, trackInfo, cand, bestTicks);
        if (nt !== null && nt < bestTicks) {
          best = cand.slice(0, nt * 2);
          bestTicks = nt;
          improvements += 1;
          improved = true;
        }
      }
    }
  }

  // Pass 2: joint apex steer + full-throttle perturbation
  const STEER_DELTAS = [-48, -24, 24, 48];
  const THROTTLE_OPTS = [127, 64, 0, -64];
  for (const win of [12, 6]) {
    let improved = true;
    let rounds = 0;
    while (improved && rounds < 2) {
      improved = false;
      rounds += 1;
      for (let start = 0; start < bestTicks; start += win) {
        const end = Math.min(bestTicks, start + win);
        let localBest = null;
        let localBestTicks = bestTicks;
        for (const dS of STEER_DELTAS) {
          for (const tQ of THROTTLE_OPTS) {
            const cand = best.slice();
            for (let t = start; t < end; t += 1) {
              cand[t * 2] = Math.max(-127, Math.min(127, cand[t * 2] + dS));
              cand[t * 2 + 1] = tQ;
            }
            const nt = evalLapTicks(adapter, trackInfo, cand, localBestTicks);
            if (nt !== null && nt < localBestTicks) {
              localBestTicks = nt;
              localBest = cand.slice(0, nt * 2);
            }
          }
        }
        if (localBest !== null) {
          best = localBest;
          bestTicks = localBestTicks;
          improvements += 1;
          improved = true;
        }
      }
    }
  }

  return { flat: best, lapTicks: bestTicks, improvements };
}

function buildSubmission(trackInfo, agentId, replay1, replay2, extraNotes, extraMeta = {}) {
  if (replay1.hash !== replay2.hash) {
    throw new Error(
      `Determinism failure on ${trackInfo.name} (${agentId}): ${replay1.hash} !== ${replay2.hash}`,
    );
  }
  const c = replay1.canonical;
  const completed = c.completed;
  const metricLabel = completed ? "lap_ticks" : "progress_ratio";
  const higherIsBetter = !completed;
  const finalScore = completed ? c.lapTicks : Number(c.progressRatio.toFixed(6));

  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: trackInfo.name,
    rng_seed: 0,
    tick_rate_hz: TICK_RATE_HZ,
    actions: replay1.rle,
    final_score: finalScore,
    frames_or_moves: c.ticks,
    metric_label: metricLabel,
    higher_is_better: higherIsBetter,
    determinism_hash: replay1.hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: extraNotes,
    extra: {
      track: c.track,
      track_length_px: Number(c.trackLength.toFixed(3)),
      track_width_px: c.trackWidth,
      outcome: c.outcome,
      completed: c.completed,
      crashes: c.crashes,
      ticks: c.ticks,
      lap_ticks: c.lapTicks,
      lap_time_s: c.lapTimeS !== null ? Number(c.lapTimeS.toFixed(6)) : null,
      ref_lap_ticks: c.refLapTicks,
      ref_lap_time_s: Number((c.refLapTicks / TICK_RATE_HZ).toFixed(6)),
      progress_px: Number(c.progress.toFixed(3)),
      progress_ratio: Number(c.progressRatio.toFixed(6)),
      avg_speed_px_per_tick: Number(c.avgSpeed.toFixed(4)),
      max_speed_px_per_tick: Number(c.maxSpeed.toFixed(4)),
      min_clearance_px: Number(c.minClearance.toFixed(3)),
      wall_proximity_ticks: c.wallProximityTicks,
      wall_penalty: Number(c.wallPenalty.toFixed(4)),
      fitness: Number(c.fitness.toFixed(3)),
      rle_segments: replay1.rle.length,
      ...extraMeta,
    },
  };
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const adapter = await createAdapter();
  const summaryRows = [];

  for (const name of TRACK_NAMES) {
    const t0 = Date.now();
    const trackInfo = adapter.loadTrack(name);

    // 1) Baseline: full throttle straight ahead
    const baseFlat = runFullThrottleBaseline(adapter, trackInfo, 1200);
    const baseR1 = adapter.replayAndHash(trackInfo, baseFlat);
    const baseR2 = adapter.replayAndHash(trackInfo, adapter.rleDecode(baseR1.rle));
    const baseSub = buildSubmission(
      trackInfo,
      "full_throttle_baseline",
      baseR1,
      baseR2,
      "RLE-encoded quantized inputs [ticks, steer_q127, throttle_q127]. Double-run verified via unmodified upstream stepCar().",
    );
    const baseFile = path.join(OUT_DIR, `${GAME_ID}_baseline_${name}_seed0.json`);
    fs.writeFileSync(baseFile, JSON.stringify(baseSub, null, 2) + "\n", "utf8");

    // 2) Reference centerline follower (logged for comparison)
    const refFlat = runCenterlinePolicy(adapter, trackInfo, 3000, 0.92);
    const refR1 = adapter.replayAndHash(trackInfo, refFlat);

    // 3) Two-stage MPC / beam search + coordinate-descent trajectory optimization TAS
    const mpcFlat = runMpcBeamTas(adapter, trackInfo, 2400);
    const mpcR1 = adapter.replayAndHash(trackInfo, mpcFlat);
    const opt = optimizeLapTape(adapter, trackInfo, mpcFlat);
    const optR1 = adapter.replayAndHash(trackInfo, opt.flat);
    const optR2 = adapter.replayAndHash(trackInfo, adapter.rleDecode(optR1.rle));

    const tasSub = buildSubmission(
      trackInfo,
      "mpc_beam_trajopt_tas",
      optR1,
      optR2,
      "Two-stage safety-first MPC beam search + local trajectory optimization (coordinate descent). RLE-encoded quantized inputs [ticks, steer_q127, throttle_q127]. Double-run verified via unmodified upstream stepCar().",
      {
        mpc_initial_lap_ticks: mpcR1.canonical.lapTicks,
        trajopt_improvements: opt.improvements,
        centerline_ref_lap_ticks: refR1.canonical.lapTicks,
        centerline_ref_crashes: refR1.canonical.crashes,
        speedup_vs_ref_pct:
          optR1.canonical.lapTicks !== null && trackInfo.refLapTicks > 0
            ? Number(((1 - optR1.canonical.lapTicks / trackInfo.refLapTicks) * 100).toFixed(2))
            : null,
      },
    );
    const tasFile = path.join(OUT_DIR, `${GAME_ID}_tas_${name}_seed0.json`);
    fs.writeFileSync(tasFile, JSON.stringify(tasSub, null, 2) + "\n", "utf8");

    const elapsedS = ((Date.now() - t0) / 1000).toFixed(2);
    const row = {
      track: name,
      length_px: Number(trackInfo.index.length.toFixed(1)),
      ref_est_ticks: trackInfo.refLapTicks,
      baseline: {
        outcome: baseR1.canonical.outcome,
        ticks: baseR1.canonical.ticks,
        crashes: baseR1.canonical.crashes,
        progress_ratio: Number(baseR1.canonical.progressRatio.toFixed(4)),
        max_speed: Number(baseR1.canonical.maxSpeed.toFixed(3)),
        hash: baseR1.hash,
      },
      centerline_p: {
        outcome: refR1.canonical.outcome,
        lap_ticks: refR1.canonical.lapTicks,
        crashes: refR1.canonical.crashes,
        avg_speed: Number(refR1.canonical.avgSpeed.toFixed(3)),
      },
      mpc_init: {
        outcome: mpcR1.canonical.outcome,
        lap_ticks: mpcR1.canonical.lapTicks,
        crashes: mpcR1.canonical.crashes,
      },
      tas: {
        outcome: optR1.canonical.outcome,
        lap_ticks: optR1.canonical.lapTicks,
        lap_time_s: optR1.canonical.lapTimeS !== null ? Number(optR1.canonical.lapTimeS.toFixed(4)) : null,
        crashes: optR1.canonical.crashes,
        avg_speed: Number(optR1.canonical.avgSpeed.toFixed(3)),
        max_speed: Number(optR1.canonical.maxSpeed.toFixed(3)),
        min_clearance: Number(optR1.canonical.minClearance.toFixed(2)),
        improvements: opt.improvements,
        rle_segments: optR1.rle.length,
        hash: optR1.hash,
      },
      elapsed_s: Number(elapsedS),
    };
    summaryRows.push(row);
    console.log(JSON.stringify(row));
  }

  fs.writeFileSync(
    path.join("/tmp/otb_neuro_racer_lab", "summary.json"),
    JSON.stringify({ game_id: GAME_ID, commit_sha: COMMIT_SHA, tracks: summaryRows }, null, 2) + "\n",
    "utf8",
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
