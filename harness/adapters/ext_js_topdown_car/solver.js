'use strict';

const {
  FIXED_DT,
  encodeAction,
  parseAction,
  createEnv,
  replayActions,
} = require('./adapter');

function wrapAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

/**
 * Simple deterministic seeded PRNG for solver optimization (separate from env RNG).
 */
function makeRng(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6D2B79F5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Checks whether a rollout position (x, y) violates any static hazard on the track.
 */
function checkHazardsAt(track, x, y) {
  const bounds = track.bounds;
  const margin = 42; // extra safety buffer over 34 wall margin
  if (
    x < bounds.minX + margin
    || x > bounds.maxX - margin
    || y < bounds.minY + margin
    || y > bounds.maxY - margin
  ) {
    return { hit: true, reason: 'wall' };
  }
  if (track.trees) {
    for (const tree of track.trees) {
      const dist = Math.hypot(x - tree.x, y - tree.y);
      if (dist < tree.trunkRadius + 38) return { hit: true, reason: 'tree' };
    }
  }
  if (track.barriers) {
    for (const b of track.barriers) {
      const cos = Math.cos(-b.angle);
      const sin = Math.sin(-b.angle);
      const rx = x - b.x;
      const ry = y - b.y;
      const lx = rx * cos - ry * sin;
      const ly = rx * sin + ry * cos;
      const cx = clamp(lx, -b.w / 2, b.w / 2);
      const cy = clamp(ly, -b.h / 2, b.h / 2);
      if (Math.hypot(lx - cx, ly - cy) < 34) return { hit: true, reason: 'barrier' };
    }
  }
  if (track.cones) {
    for (const cone of track.cones) {
      if (cone.state !== 'standing') continue;
      const dist = Math.hypot(x - cone.originX, y - cone.originY);
      if (dist < cone.radius + 36) return { hit: true, reason: 'cone' };
    }
  }
  return { hit: false, reason: null };
}

/**
 * Desired lateral offset (relative to oval centerline R) for the fast inner-apex line.
 * Negative offset = closer to inside of the clockwise loop.
 */
function racingLineOffset(spec, lapS, lateralBias = -85) {
  if (spec.id === 'demo_gp_circuit') {
    const g = spec.geom;
    const rawS = ((lapS + (g.yS - g.yStart)) % g.totalLen + g.totalLen) % g.totalLen;
    // West straight (going North: y=750 -> -500): smoothly transition from finish line to inside edge (x <= +90)
    if (rawS < g.straightLen) {
      if (rawS < 200) return -60;
      if (rawS > g.straightLen - 220) return lateralBias;
      return -75;
    }
    // North Sweeper arc (going clockwise): hug inside curb (R=400, inner curb R=280 -> keep car center >= 302 => offset >= -98)
    if (rawS < g.straightLen + g.arcLen) {
      return lateralBias;
    }
    // East straight (going South: y=-500 -> 750): cones exist at x<=772, so stay safely at x >= 805 (offset >= +5)
    if (rawS < 2 * g.straightLen + g.arcLen) {
      const u = rawS - (g.straightLen + g.arcLen);
      // Smoothly exit corner toward x=812, clear cones, then dive back inside for South hairpin
      if (u < 180) return -30 + (u / 180) * 44; // -30 -> +14
      if (u > g.straightLen - 200) {
        const w = (u - (g.straightLen - 200)) / 200;
        return 14 + w * (lateralBias - 14);
      }
      return 14; // x = 814 (well clear of x=760+12+17=789 cone clearance)
    }
    // South Return Loop arc (going clockwise): hug inside curb
    return lateralBias;
  }

  // arena_oval_circuit (Track.ts, all asphalt inside [-1166, 1166]^2)
  return lateralBias;
}

/**
 * Baseline 1: Constant full throttle, zero steering.
 */
function runBaselineNoop(trackId, seed = 42) {
  const env = createEnv(trackId, seed);
  const actions = [];
  const maxTicks = env.spec.maxTicks;
  const noop = encodeAction(1, 0);
  for (let i = 0; i < maxTicks; i += 1) {
    actions.push(noop);
    const st = env.step(noop);
    if (st.lapCompleted || st.crashes >= 10) break;
  }
  return { actions, finalState: env.getState() };
}

/**
 * Baseline 2: Simple pure-pursuit centerline follower (throttle = 1, P-controller).
 */
function runBaselineLookahead(trackId, seed = 42) {
  const env = createEnv(trackId, seed);
  const { spec } = env;
  const actions = [];
  const lookaheadDist = trackId === 'demo_gp_circuit' ? 145 : 185;
  const lateralOffset = trackId === 'demo_gp_circuit' ? 16 : 0; // slight +16 on demo clears East cones on centerline

  for (let i = 0; i < spec.maxTicks; i += 1) {
    const st = env.getState();
    const proj = spec.geom.project(st.x, st.y);
    const target = spec.geom.pointAt(proj.lapS + lookaheadDist, lateralOffset);
    const desiredAngle = Math.atan2(target.y - st.y, target.x - st.x);
    const err = wrapAngle(desiredAngle - st.angle);
    const steer = clamp(err * 2.1, -1, 1);
    const action = encodeAction(1, steer);
    actions.push(action);
    const next = env.step(action);
    if (next.lapCompleted) break;
  }
  return { actions, finalState: env.getState() };
}

/**
 * Receding-horizon sampling-based MPC racing/drift controller.
 */
function runMpcRollout(trackId, seed = 42, opts = {}) {
  const {
    lateralBias = trackId === 'demo_gp_circuit' ? -82 : -220,
    horizon = 26,
    steerSamples = [-1.0, -0.75, -0.5, -0.25, -0.1, 0.0, 0.1, 0.25, 0.5, 0.75, 1.0],
    throttleSamples = [1.0, 0.5, 0.0],
    scrubWeight = 0.08,
    offTrackPenalty = 850,
    apexWeight = 0.45,
    actionHold = 2,
  } = opts;

  const env = createEnv(trackId, seed);
  const { spec, track, baseConfig } = env;
  const g = spec.geom;
  const actions = [];
  let cachedAction = encodeAction(1, 0);

  for (let t = 0; t < spec.maxTicks; t += 1) {
    const st = env.getState();
    if (t % actionHold === 0) {
      const startProj = g.project(st.x, st.y);
      let bestScore = -Infinity;
      let bestThrottle = 1;
      let bestSteer = 0;

      // Compute rough lookahead steering hint to also include a smooth tracking candidate
      const laDist = trackId === 'demo_gp_circuit' ? 125 : 170;
      const targetOff = racingLineOffset(spec, startProj.lapS + laDist, lateralBias);
      const tgt = g.pointAt(startProj.lapS + laDist, targetOff);
      const hintErr = wrapAngle(Math.atan2(tgt.y - st.y, tgt.x - st.x) - st.angle);
      const hintSteer = Math.round(clamp(hintErr * 2.4, -1, 1) * 20) / 20;

      const cands = steerSamples.slice();
      if (!cands.includes(hintSteer)) cands.push(hintSteer);

      for (let ti = 0; ti < throttleSamples.length; ti += 1) {
        const throttle = throttleSamples[ti];
        for (let si = 0; si < cands.length; si += 1) {
          const steer = cands[si];
          const rCar = env.cloneForRollout();
          let prevLapS = startProj.lapS;
          let progress = 0;
          let penalty = 0;
          let crashed = false;
          let offTrack = 0;

          for (let h = 0; h < horizon; h += 1) {
            // Apply same candidate for first 6 ticks, then steer toward racing line
            let hSteer = steer;
            let hThrottle = throttle;
            if (h >= 6) {
              const p = g.project(rCar.x, rCar.y);
              const off = racingLineOffset(spec, p.lapS + laDist, lateralBias);
              const pt = g.pointAt(p.lapS + laDist, off);
              const e = wrapAngle(Math.atan2(pt.y - rCar.y, pt.x - rCar.x) - rCar.angle);
              hSteer = clamp(e * 2.2, -1, 1);
              hThrottle = 1.0;
            }

            const surface = track.getSurfaceAt
              ? track.getSurfaceAt(rCar.x, rCar.y)
              : { type: 'asphalt', gripMultiplier: 1.0, dragMultiplier: 1.0 };

            const cfg = (surface.gripMultiplier < 1.0 || surface.dragMultiplier > 1.0)
              ? {
                  ...baseConfig,
                  driftFactor: Math.max(0.70, baseConfig.driftFactor * surface.gripMultiplier),
                  naturalDrag: Math.pow(baseConfig.naturalDrag, surface.dragMultiplier),
                }
              : baseConfig;

            rCar.update(FIXED_DT, hThrottle, hSteer, cfg);

            const hz = checkHazardsAt(track, rCar.x, rCar.y);
            if (hz.hit) {
              crashed = true;
              penalty += 1e6 * (horizon - h + 1);
              break;
            }

            if (surface.type !== 'asphalt') {
              offTrack += 1;
              penalty += offTrackPenalty;
            }

            const curProj = g.project(rCar.x, rCar.y);
            let ds = curProj.lapS - prevLapS;
            if (ds < -g.totalLen / 2) ds += g.totalLen;
            if (ds > g.totalLen / 2) ds -= g.totalLen;
            progress += ds;
            prevLapS = curProj.lapS;

            const desiredOff = racingLineOffset(spec, curProj.lapS, lateralBias);
            const offErr = Math.abs(curProj.dist - desiredOff);
            penalty += offErr * apexWeight;
            penalty += Math.abs(hSteer) * scrubWeight * 6;
            if (hThrottle < 1.0) penalty += (1.0 - hThrottle) * 0.6;
          }

          // Bonus for ending fast and aligned with track tangent
          const endProj = g.project(rCar.x, rCar.y);
          const endPt = g.pointAt(endProj.lapS + 20, racingLineOffset(spec, endProj.lapS + 20, lateralBias));
          const alignErr = Math.abs(wrapAngle(Math.atan2(endPt.ty, endPt.tx) - rCar.angle));

          const score = progress * 2.4 + rCar.speed * 0.32 - alignErr * 18.0 - penalty - (crashed ? 1e8 : 0) - offTrack * 20;
          if (score > bestScore) {
            bestScore = score;
            bestThrottle = throttle;
            bestSteer = steer;
          }
        }
      }
      cachedAction = encodeAction(bestThrottle, bestSteer);
    }

    actions.push(cachedAction);
    const next = env.step(cachedAction);
    if (next.lapCompleted) break;
  }

  return { actions, finalState: env.getState() };
}

/**
 * Multi-pass trajectory optimization (windowed coordinate/random shooting)
 * strictly improving lap time while enforcing 0 crashes and 0 off-track ticks.
 */
function optimizeTrajectory(trackId, seed, initialActions, iterations = 240, optSeed = 1337) {
  const rng = makeRng(optSeed);
  let bestActions = initialActions.slice();
  let bestState = replayActions(trackId, seed, bestActions);

  const isBetter = (cand, best) => {
    // Hard preference: 0 crashes
    if (cand.crashes !== best.crashes) return cand.crashes < best.crashes;
    // Hard preference: 0 off-track ticks
    if (cand.offTrackTicks !== best.offTrackTicks) return cand.offTrackTicks < best.offTrackTicks;
    // Completed lap beats incomplete
    if (cand.lapCompleted !== best.lapCompleted) return cand.lapCompleted;
    if (cand.lapCompleted && best.lapCompleted) {
      if (cand.lapTick !== best.lapTick) return cand.lapTick < best.lapTick;
      return cand.avgSpeed > best.avgSpeed;
    }
    return cand.cumulativeProgress > best.cumulativeProgress;
  };

  for (let it = 0; it < iterations; it += 1) {
    const len = bestActions.length;
    if (len < 10) break;

    const candActions = bestActions.slice();
    const startIdx = Math.floor(rng() * (len - 8));
    const maxWin = it < iterations * 0.35 ? 64 : (it < iterations * 0.7 ? 32 : 14);
    const winLen = 3 + Math.floor(rng() * maxWin);
    const endIdx = Math.min(len, startIdx + winLen);

    const mode = rng();
    if (mode < 0.65) {
      // Smooth steering bump (reduces scrub or cuts corner apex tighter)
      const amp = (rng() * 2 - 1) * (it < iterations * 0.35 ? 0.45 : (it < iterations * 0.7 ? 0.22 : 0.10));
      for (let i = startIdx; i < endIdx; i += 1) {
        const u = (i - startIdx + 0.5) / (endIdx - startIdx);
        const w = Math.sin(u * Math.PI); // Hann-like smooth window
        const p = parseAction(candActions[i]);
        candActions[i] = encodeAction(p.throttle, clamp(p.steer + amp * w, -1, 1));
      }
    } else if (mode < 0.90) {
      // Straighten steering toward 0 (saves steerScrub deceleration!)
      const shrink = 0.3 + rng() * 0.6;
      for (let i = startIdx; i < endIdx; i += 1) {
        const p = parseAction(candActions[i]);
        candActions[i] = encodeAction(p.throttle, p.steer * shrink);
      }
    } else {
      // Ensure full throttle where possible
      for (let i = startIdx; i < endIdx; i += 1) {
        const p = parseAction(candActions[i]);
        candActions[i] = encodeAction(1.0, p.steer);
      }
    }

    const candState = replayActions(trackId, seed, candActions);
    if (isBetter(candState, bestState)) {
      const trimLen = candState.lapCompleted ? candState.lapTick : candActions.length;
      bestActions = candActions.slice(0, trimLen);
      bestState = candState;
    }
  }

  return { actions: bestActions, finalState: bestState };
}

/**
 * Full MPC + Trajectory Optimization sweep across inner-apex offsets.
 */
function runTasMpcTrajopt(trackId, seed = 42) {
  const candidates = trackId === 'demo_gp_circuit'
    ? [
        { name: 'mpc_tight_n92', lateralBias: -92, horizon: 26, apexWeight: 0.40, scrubWeight: 0.10 },
        { name: 'mpc_mid_n82', lateralBias: -82, horizon: 26, apexWeight: 0.48, scrubWeight: 0.10 },
        { name: 'mpc_safe_n68', lateralBias: -68, horizon: 24, apexWeight: 0.42, scrubWeight: 0.08 },
      ]
    : [
        { name: 'mpc_tight_n240', lateralBias: -240, horizon: 28, apexWeight: 0.50, scrubWeight: 0.10 },
        { name: 'mpc_ultra_n300', lateralBias: -300, horizon: 28, apexWeight: 0.45, scrubWeight: 0.10 },
        { name: 'mpc_mid_n160', lateralBias: -160, horizon: 26, apexWeight: 0.45, scrubWeight: 0.10 },
      ];

  let best = null;
  for (const cfg of candidates) {
    const res = runMpcRollout(trackId, seed, cfg);
    const valid = res.finalState.lapCompleted && res.finalState.crashes === 0 && res.finalState.offTrackTicks === 0;
    const score = valid
      ? -res.finalState.lapTick
      : (res.finalState.lapCompleted && res.finalState.crashes === 0
          ? -10000 - res.finalState.lapTick - res.finalState.offTrackTicks * 50
          : -1e7 + res.finalState.cumulativeProgress);
    console.log(`[MPC ${trackId}] ${cfg.name}: lap=${res.finalState.lapCompleted} tick=${res.finalState.lapTick} crashes=${res.finalState.crashes} offTrack=${res.finalState.offTrackTicks} avgSpd=${res.finalState.avgSpeed.toFixed(1)}`);
    if (!best || score > best.score) {
      best = { name: cfg.name, score, ...res };
    }
  }

  console.log(`[TrajOpt ${trackId}] starting from ${best.name} (tick=${best.finalState.lapTick}, crashes=${best.finalState.crashes}, offTrack=${best.finalState.offTrackTicks})`);
  let refined = { actions: best.actions, finalState: best.finalState };
  for (const os of [2026, 2027, 2028, 2029]) {
    const r = optimizeTrajectory(trackId, seed, best.actions, 800, os);
    const rValid = r.finalState.lapCompleted && r.finalState.crashes === 0 && r.finalState.offTrackTicks === 0;
    const cValid = refined.finalState.lapCompleted && refined.finalState.crashes === 0 && refined.finalState.offTrackTicks === 0;
    if (rValid && (!cValid || r.finalState.lapTick < refined.finalState.lapTick)) {
      refined = r;
    }
    console.log(`  [restart seed=${os}] tick=${r.finalState.lapTick} crashes=${r.finalState.crashes} offTrack=${r.finalState.offTrackTicks} avgSpd=${r.finalState.avgSpeed.toFixed(1)}`);
  }
  console.log(`[TrajOpt ${trackId}] best refined: lap=${refined.finalState.lapCompleted} tick=${refined.finalState.lapTick} crashes=${refined.finalState.crashes} offTrack=${refined.finalState.offTrackTicks} avgSpd=${refined.finalState.avgSpeed.toFixed(1)}`);

  return {
    mpcSeedName: best.name,
    mpcState: best.finalState,
    actions: refined.actions,
    finalState: refined.finalState,
  };
}

module.exports = {
  runBaselineNoop,
  runBaselineLookahead,
  runMpcRollout,
  optimizeTrajectory,
  runTasMpcTrajopt,
};
