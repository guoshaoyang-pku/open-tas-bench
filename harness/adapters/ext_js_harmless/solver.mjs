// Baseline & TAS-optimized 3D space combat solvers for atomic14/harmless.
// Outputs discrete real-keyboard action tokens (L/R/U/D/+/-/F/E or ".") per 60Hz tick.

import {
  THREE,
  FIXED_DT,
  PLAYER_FLIGHT,
  LASER_RANGE,
  hitCone,
  canFire,
  canAffordLaserShot,
  rampFlightRate,
  encodeAction,
  createEnv,
} from "./adapter.mjs";

const _nose = new THREE.Vector3();
const _toTarget = new THREE.Vector3();
const _vel = new THREE.Vector3();
const _aim = new THREE.Vector3();
const _localDir = new THREE.Vector3();
const _invQ = new THREE.Quaternion();
const _testQ = new THREE.Quaternion();
const _dq = new THREE.Quaternion();
const _axisZ = new THREE.Vector3(0, 0, 1);
const _axisX = new THREE.Vector3(1, 0, 0);
const _testNose = new THREE.Vector3();

function getAliveNpcs(state) {
  return state.npcs.filter((r) => r.npc.state.alive);
}

function canHitAnyNow(state) {
  if (!canFire(state.sys) || !canAffordLaserShot(state.sys)) return false;
  _nose.set(0, 0, -1).applyQuaternion(state.player.quaternion);
  for (const r of state.npcs) {
    if (!r.npc.state.alive) continue;
    _toTarget.copy(r.npc.object.position).sub(state.player.position);
    const dist = _toTarget.length();
    if (dist > LASER_RANGE) continue;
    if (_nose.angleTo(_toTarget) <= hitCone(r.radius, dist)) return true;
  }
  return false;
}

// Baseline: mirrors upstream ScriptedCoPilot (bank-to-turn with roll gate, offNose target pick)
export function solveBaseline(scenarioId, seed) {
  const env = createEnv(scenarioId, seed);
  const actions = [];
  const t0 = performance.now();

  while (!env.state.done) {
    const st = env.state;
    const alive = getAliveNpcs(st);
    let roll = 0;
    let pitch = 0;
    let throttle = 0;
    let fire = false;
    const ecm = st.missileInbound;

    if (alive.length > 0) {
      _nose.set(0, 0, -1).applyQuaternion(st.player.quaternion);
      let best = alive[0];
      let bestCost = Infinity;
      for (const r of alive) {
        _toTarget.copy(r.npc.object.position).sub(st.player.position);
        const dist = _toTarget.length();
        const ang = _nose.angleTo(_toTarget);
        const cost = ang + dist / 4000;
        if (cost < bestCost) {
          bestCost = cost;
          best = r;
        }
      }

      const tgtPos = best.npc.object.position;
      _toTarget.copy(tgtPos).sub(st.player.position);
      const dist = _toTarget.length();
      const facing = _nose.angleTo(_toTarget);
      const cone = hitCone(best.radius, dist);

      // Compute target in player local frame
      _invQ.copy(st.player.quaternion).invert();
      _localDir.copy(_toTarget).applyQuaternion(_invQ).normalize();

      // Bank-to-turn with upstream-style roll gate
      const lateral = _localDir.x;
      const vertical = _localDir.y;
      const rollErr = Math.atan2(lateral, Math.abs(vertical) + 0.05);
      const needTurn = facing > cone * 0.5;
      if (needTurn) {
        if (Math.abs(lateral) > 0.08) {
          roll = lateral > 0 ? -1 : 1; // negative roll banks right (+x) into pitch-up plane
        }
        // Roll gate: hold pitch until target is reasonably aligned vertically
        if (Math.abs(rollErr) < 0.45 || _localDir.z > 0.2) {
          if (Math.abs(vertical) > 0.03) {
            pitch = vertical > 0 ? 1 : -1;
          } else if (_localDir.z > 0) {
            pitch = 1;
          }
        }
      }

      // Simple pursuit standoff throttle
      const standoff = 1000;
      if (dist > standoff + 400 && facing < 0.8) throttle = 1;
      else if (dist < standoff - 200 || facing > 1.2) throttle = -1;
      else throttle = 0;

      // Trigger only when inside hit cone
      fire = canHitAnyNow(st);
    }

    const tok = encodeAction(roll, pitch, throttle, fire, ecm);
    actions.push(tok);
    env.step(tok);
  }

  const solveSec = (performance.now() - t0) / 1000;
  return {
    actions,
    digest: env.canonicalDigest(),
    solve_elapsed_sec: Math.round(solveSec * 1000) / 1000,
    params: { kind: "baseline_scripted_autopilot" },
  };
}

// One-pass TAS evaluation with configurable steering/throttle/lead/target params
function runTasPolicy(scenarioId, seed, params) {
  const env = createEnv(scenarioId, seed);
  const actions = [];
  const dt = FIXED_DT;
  const maxRoll = PLAYER_FLIGHT.maxRoll;
  const maxPitch = PLAYER_FLIGHT.maxPitch;

  while (!env.state.done) {
    const st = env.state;
    const alive = getAliveNpcs(st);
    let roll = 0;
    let pitch = 0;
    let throttle = 0;
    let fire = false;
    const ecm = st.missileInbound;

    if (alive.length > 0) {
      _nose.set(0, 0, -1).applyQuaternion(st.player.quaternion);

      // Threat-prioritized target selection (focus weak targets to drop inbound DPS)
      let best = alive[0];
      let bestCost = Infinity;
      for (const r of alive) {
        _toTarget.copy(r.npc.object.position).sub(st.player.position);
        const dist = _toTarget.length();
        const ang = _nose.angleTo(_toTarget);
        const hpFrac = Math.max(0.05, r.npc.state.energy / Math.max(1, r.npc.maxEnergy));
        const cost = ang + (dist / params.distWeight) + (hpFrac * params.hpWeight);
        if (cost < bestCost) {
          bestCost = cost;
          best = r;
        }
      }

      const tgtPos = best.npc.object.position;
      const dist = tgtPos.distanceTo(st.player.position);

      // Predictive lead (where target moves during our nose swing)
      _vel.set(0, 0, -1).applyQuaternion(best.npc.object.quaternion).multiplyScalar(best.npc.state.speed);
      _toTarget.copy(tgtPos).sub(st.player.position);
      const facing = _nose.angleTo(_toTarget);
      const leadT = Math.min(params.maxLead, params.leadGain * facing);
      _aim.copy(tgtPos).addScaledVector(_vel, leadT).sub(st.player.position).normalize();

      // Exact coupled 1-step (horizon-weighted) lookahead over all 9 discrete (roll, pitch) keyboard actions
      // Evaluates the exact PlayerShip rampFlightRate + quaternion integration!
      const curRoll = st.player.rollRate;
      const curPitch = st.player.pitchRate;
      let bestAng = Infinity;
      const lookaheadSteps = params.lookaheadSteps;
      const rOpts = [-1, 0, 1];
      const pOpts = [-1, 0, 1];

      for (const ri of rOpts) {
        const rr1 = rampFlightRate(curRoll, ri * maxRoll, ri !== 0, dt);
        for (const pi of pOpts) {
          let rr = rr1;
          let pr = rampFlightRate(curPitch, pi * maxPitch, pi !== 0, dt);
          _testQ.copy(st.player.quaternion);

          // Step exact roll + pitch integration over horizon
          for (let s = 0; s < lookaheadSteps; s++) {
            if (s > 0) {
              rr = rampFlightRate(rr, ri * maxRoll, ri !== 0, dt);
              pr = rampFlightRate(pr, pi * maxPitch, pi !== 0, dt);
            }
            _dq.setFromAxisAngle(_axisZ, rr * dt);
            _testQ.multiply(_dq);
            _dq.setFromAxisAngle(_axisX, pr * dt);
            _testQ.multiply(_dq);
          }

          _testNose.set(0, 0, -1).applyQuaternion(_testQ);
          let ang = _testNose.angleTo(_aim);

          // Slight tie-breaker favoring banking target into pitch plane when far off-axis
          if (facing > 0.35) {
            _invQ.copy(_testQ).invert();
            _localDir.copy(_aim).applyQuaternion(_invQ);
            ang += Math.abs(_localDir.x) * params.bankBias;
          }
          // Prefer keeping ship upright/stable when already aligned inside cone
          if (ang < hitCone(best.radius, dist) * 0.6 && ri === 0 && pi === 0) {
            ang -= 1e-4;
          }

          if (ang < bestAng) {
            bestAng = ang;
            roll = ri;
            pitch = pi;
          }
        }
      }

      // Optimal throttle: sprint when closing / far, brake inside standoff or during hard turn
      const standoff = params.standoff;
      if (dist > LASER_RANGE * 0.9 && facing < 1.1) {
        throttle = 1;
      } else if (dist > standoff + 250 && facing < params.sprintCone) {
        throttle = 1;
      } else if (dist < standoff - 100 || facing > params.brakeCone) {
        throttle = -1;
      } else {
        throttle = 0;
      }

      // Frame-exact laser trigger: only fire when shot actually connects (zero wasted heat/energy)
      fire = canHitAnyNow(st);
    }

    const tok = encodeAction(roll, pitch, throttle, fire, ecm);
    actions.push(tok);
    env.step(tok);
  }

  return {
    actions,
    digest: env.canonicalDigest(),
    params,
  };
}

// Deterministic parameter search over coupled lookahead + banking + throttle profiles
const PARAM_GRID = [
  { name: "balanced_h4", lookaheadSteps: 4, leadGain: 0.45, maxLead: 0.7, bankBias: 0.14, standoff: 750, sprintCone: 0.85, brakeCone: 1.05, distWeight: 3500, hpWeight: 0.35 },
  { name: "aggro_h6",    lookaheadSteps: 6, leadGain: 0.55, maxLead: 0.85, bankBias: 0.22, standoff: 550, sprintCone: 1.0,  brakeCone: 1.2,  distWeight: 3000, hpWeight: 0.55 },
  { name: "tight_h8",    lookaheadSteps: 8, leadGain: 0.40, maxLead: 0.65, bankBias: 0.28, standoff: 450, sprintCone: 0.9,  brakeCone: 1.1,  distWeight: 4000, hpWeight: 0.45 },
  { name: "turret_h6",   lookaheadSteps: 6, leadGain: 0.30, maxLead: 0.5,  bankBias: 0.18, standoff: 950, sprintCone: 0.65, brakeCone: 0.8,  distWeight: 3800, hpWeight: 0.60 },
  { name: "snipe_h10",   lookaheadSteps: 10,leadGain: 0.50, maxLead: 0.8,  bankBias: 0.32, standoff: 850, sprintCone: 0.75, brakeCone: 0.9,  distWeight: 3200, hpWeight: 0.50 },
  { name: "brawler_h5",  lookaheadSteps: 5, leadGain: 0.60, maxLead: 0.9,  bankBias: 0.25, standoff: 350, sprintCone: 1.1,  brakeCone: 1.3,  distWeight: 2500, hpWeight: 0.40 },
];

export function solveTas(scenarioId, seed) {
  const t0 = performance.now();
  let best = null;
  for (const params of PARAM_GRID) {
    const res = runTasPolicy(scenarioId, seed, params);
    if (!best) {
      best = res;
      continue;
    }
    const a = res.digest;
    const b = best.digest;
    // Rank: solved > final_score > fewer ticks
    if (
      (a.solved && !b.solved) ||
      (a.solved === b.solved && a.final_score > b.final_score) ||
      (a.solved === b.solved && a.final_score === b.final_score && a.tick < b.tick)
    ) {
      best = res;
    }
  }
  const solveSec = (performance.now() - t0) / 1000;
  return {
    ...best,
    solve_elapsed_sec: Math.round(solveSec * 1000) / 1000,
    search_candidates: PARAM_GRID.length,
  };
}
