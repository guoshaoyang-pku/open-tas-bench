import { RACE_CONST, RaceSim } from '../core/race.mjs';

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function steerToward(sim, reach, side, gain) {
  const tgt = sim.ahead(reach, side);
  const local = sim.worldToLocal(tgt.x, tgt.z);
  return clamp(-Math.atan2(local.x, local.z) * gain, -1, 1);
}

function runRacePolicy(seed, params, maxFrames = 6000) {
  const sim = new RaceSim(seed);
  const actions = [];
  for (let f = 0; f < maxFrames && !sim.finished; f++) {
    const speed = Math.max(0, sim.speed);
    const now = sim.directionAhead(0);
    const later = sim.directionAhead(params.bendBase + speed * params.bendSpeed);
    const dot = clamp(now.x * later.x + now.z * later.z, -1, 1);
    const bend = Math.acos(dot);

    // Racing line apex bias: hug inside edge of upcoming corner
    let side = params.lane;
    if (params.apexGain > 0) {
      const look = sim.directionAhead(params.apexLook + speed * 0.3);
      const cross = now.x * look.z - now.z * look.x; // >0 turns left, <0 turns right
      side = clamp(cross * params.apexGain, -params.maxApex, params.maxApex);
    }

    const reach = params.reachBase + speed * params.reachSpeed;
    const steer = steerToward(sim, reach, side, params.steerGain);
    const wanted = RACE_CONST.topSpeed * params.pace * (1 - clamp(bend * params.bendBrake, 0, params.maxSlow));
    const throttle = clamp((wanted - speed) * params.throttleGain, -1, 1);

    const act = { f, t: Number(throttle.toFixed(3)), s: Number(steer.toFixed(3)) };
    actions.push(act);
    sim.step({ throttle: act.t, steer: act.s });
  }
  return { actions, snapshot: sim.snapshot() };
}

export function solveRaceBaseline(seed = 42, maxFrames = 6000) {
  // Matches upstream CarDriver.ts spline follower defaults
  return runRacePolicy(seed, {
    lane: 0,
    pace: 0.9,
    reachBase: 7,
    reachSpeed: 0.45,
    steerGain: 2.2,
    bendBase: 12,
    bendSpeed: 0.5,
    bendBrake: 0.6,
    maxSlow: 0.45,
    throttleGain: 0.3,
    apexGain: 0,
    apexLook: 0,
    maxApex: 0,
  }, maxFrames);
}

export function solveRaceTas(seed = 42, maxFrames = 6000) {
  // Deterministic coordinate grid search over racing-line & speed parameters
  let best = null;
  const paceOpts = [1.0, 1.05];
  const reachOpts = [
    [6.0, 0.34],
    [6.5, 0.30],
    [7.2, 0.28],
  ];
  const brakeOpts = [0.0, 0.12, 0.24];
  const apexOpts = [
    [0, 0, 0],
    [5.5, 16, 4.6],
    [8.0, 18, 5.2],
  ];
  const gainOpts = [2.6, 3.4];

  for (const pace of paceOpts) {
    for (const [reachBase, reachSpeed] of reachOpts) {
      for (const bendBrake of brakeOpts) {
        for (const [apexGain, apexLook, maxApex] of apexOpts) {
          for (const steerGain of gainOpts) {
            const res = runRacePolicy(seed, {
              lane: 0,
              pace,
              reachBase,
              reachSpeed,
              steerGain,
              bendBase: 14,
              bendSpeed: 0.45,
              bendBrake,
              maxSlow: 0.35,
              throttleGain: 1.0,
              apexGain,
              apexLook,
              maxApex,
            }, maxFrames);
            const fin = res.snapshot.finished;
            const score = fin ? res.snapshot.frame : 100000 - res.snapshot.progress;
            if (!best || score < best.score) {
              best = { ...res, score };
            }
          }
        }
      }
    }
  }
  return { actions: best.actions, snapshot: best.snapshot };
}
