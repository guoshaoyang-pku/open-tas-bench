import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createFlight,
  stepFlight,
  terrainHeight,
  forward,
} from './sim_bundle.mjs';
import {
  GAME_ID,
  COMMIT_SHA,
  TICK_RATE_HZ,
  FIXED_DT,
  MAX_TICKS,
  roundNum,
  encodeAction,
  decodeAction,
  replayActions,
} from './adapter.mjs';

const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;
const MAX_PITCH = 1.22;
const MAX_ROLL = 1.18;
const TARGET_RADIUS = 44;
const PLAYER_RADIUS = 22;
const GUN_SPEED = 560;
const BULLET_TTL = 3.8;
const HIT_DAMAGE = 36;
const INIT_ROUTE_PHASES = [0.37, 1.91, 3.44];
const INIT_ROUTE_HEADINGS = [0.02, -0.03, 0.045];

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const wrapAngle = (a) => {
  let x = a;
  while (x > Math.PI) x -= TAU;
  while (x < -Math.PI) x += TAU;
  return x;
};

function predictTargetTrajectories(maxTicks = 2600) {
  // Exact mirror of target kinematics from src/simulation.ts (no physics altered)
  const sim = createFlight('intercept', 7);
  const targets = sim.targets.map((t, i) => ({
    id: t.id,
    phase: INIT_ROUTE_PHASES[i],
    routeHeading: INIT_ROUTE_HEADINGS[i],
    heading: t.heading,
    pitch: t.pitch,
    roll: t.roll,
    speed: t.speed,
    x: t.position.x,
    y: t.position.y,
    z: t.position.z,
  }));

  const traj = targets.map((t) => [{ x: t.x, y: t.y, z: t.z }]);
  for (let tick = 1; tick <= maxTicks; tick++) {
    for (let i = 0; i < targets.length; i++) {
      const tg = targets[i];
      const phase = tg.phase;
      tg.phase = phase + FIXED_DT * (0.24 + i * 0.025);
      const desiredHeading = tg.routeHeading + Math.sin(phase) * 0.28;
      const headingError = wrapAngle(desiredHeading - tg.heading);
      tg.heading = wrapAngle(tg.heading + clamp(headingError, -0.52 * FIXED_DT, 0.52 * FIXED_DT));
      const desiredPitch = Math.sin(phase * 0.83 + i) * 0.09;
      tg.pitch += clamp(desiredPitch - tg.pitch, -0.38 * FIXED_DT, 0.38 * FIXED_DT);
      tg.roll = clamp(headingError * 0.8, -0.7, 0.7);
      const desiredSpeed = 128 + i * 11;
      tg.speed += (desiredSpeed - tg.speed) * Math.min(1, 42 * FIXED_DT / 100);
      const f = forward(tg.heading, tg.pitch);
      tg.x += f.x * tg.speed * FIXED_DT;
      tg.y += f.y * tg.speed * FIXED_DT;
      tg.z += f.z * tg.speed * FIXED_DT;
      const safetyFloor = terrainHeight(tg.x, tg.z) + 260;
      if (tg.y < safetyFloor) {
        tg.y = safetyFloor;
        tg.pitch = Math.max(tg.pitch, 0.12);
      }
      traj[i].push({ x: tg.x, y: tg.y, z: tg.z });
    }
  }
  return traj;
}

function segmentSphereHit(sx, sy, sz, ex, ey, ez, cx, cy, cz, r) {
  const dx = ex - sx, dy = ey - sy, dz = ez - sz;
  const ox = sx - cx, oy = sy - cy, oz = sz - cz;
  const a = dx * dx + dy * dy + dz * dz;
  const r2 = r * r;
  if (a < 1e-10) return (ox * ox + oy * oy + oz * oz) <= r2;
  const b = 2 * (ox * dx + oy * dy + oz * dz);
  const c = ox * ox + oy * oy + oz * oz - r2;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return false;
  const root = Math.sqrt(disc);
  const t1 = (-b - root) / (2 * a);
  const t2 = (-b + root) / (2 * a);
  return (t1 >= 0 && t1 <= 1) || (t2 >= 0 && t2 <= 1);
}

// Check if a bullet fired on the NEXT step (after updatePlayer) hits target index tIdx
function checkShotHitsTarget(playerPos, heading, pitch, playerSpeed, currentTick, traj, tIdx, radiusScale = 0.96) {
  const dir = forward(heading, pitch);
  const bSpeed = GUN_SPEED + playerSpeed;
  let px = playerPos.x + dir.x * 13;
  let py = playerPos.y + dir.y * 13;
  let pz = playerPos.z + dir.z * 13;
  const vx = dir.x * bSpeed;
  const vy = dir.y * bSpeed;
  const vz = dir.z * bSpeed;
  let ttl = BULLET_TTL;
  const hitR = TARGET_RADIUS * radiusScale;

  // Step 0 happens immediately in resolveProjectiles of the same tick (using updated target position = currentTick + 1)
  // For exactness, we test ticks k = 0, 1, 2, ...
  for (let k = 0; k < 235; k++) {
    const nx = px + vx * FIXED_DT;
    const ny = py + vy * FIXED_DT;
    const nz = pz + vz * FIXED_DT;
    ttl -= FIXED_DT;
    if (ttl <= 0) return -1;
    const tPos = traj[tIdx][Math.min(currentTick + 1 + k, traj[tIdx].length - 1)];
    if (segmentSphereHit(px, py, pz, nx, ny, nz, tPos.x, tPos.y, tPos.z, hitR)) {
      return currentTick + 1 + k; // arrival tick
    }
    px = nx; py = ny; pz = nz;
  }
  return -1;
}

// Solve intercept point & desired heading/pitch given player state after THIS tick's updatePlayer
function solveAim(playerPos, playerSpeed, currentTick, traj, tIdx) {
  const bSpeed = GUN_SPEED + playerSpeed;
  // Iterative fixed-point solve for time of flight
  let estTicks = 60;
  let aimH = 0, aimP = 0, tof = 1;
  for (let iter = 0; iter < 6; iter++) {
    const idx = Math.min(currentTick + 1 + Math.round(estTicks), traj[tIdx].length - 1);
    const tp = traj[tIdx][idx];
    const dx = tp.x - playerPos.x;
    const dy = tp.y - playerPos.y;
    const dz = tp.z - playerPos.z;
    const dist = Math.hypot(dx, dy, dz);
    tof = Math.max(0.01, (dist - 13) / bSpeed);
    estTicks = tof * TICK_RATE_HZ;
    aimH = Math.atan2(dx, -dz);
    aimP = Math.asin(clamp(dy / Math.max(1e-6, dist), -1, 1));
  }
  return { aimH, aimP, tof };
}

// Compute exact control inputs (pitch, roll, yaw) to hit desiredHeading, desiredPitch on this tick
function invertAttitudeControls(player, aimH, aimP, throttle = 1, afterburner = true) {
  const rollFactor = Math.min(1, 5.8 * FIXED_DT);
  const pitchFactor = Math.min(1, 4.2 * FIXED_DT);

  // Desired pitch input so that player.pitch + (pitchInput * 0.95 - player.pitch) * pitchFactor == aimP
  const desiredPitchAtt = (aimP - player.pitch) / pitchFactor + player.pitch;
  const pitchCtrl = clamp(desiredPitchAtt / 0.95, -1, 1);
  const nextPitch = clamp(
    player.pitch + (clamp(pitchCtrl * 0.95, -MAX_PITCH, MAX_PITCH) - player.pitch) * pitchFactor,
    -MAX_PITCH,
    MAX_PITCH,
  );

  // Heading error we want to close in 1 tick
  const hErr = wrapAngle(aimH - player.heading);
  // Choose roll + yaw aggressively in the direction of hErr
  const rollCmd = hErr === 0 ? 0 : clamp((hErr / FIXED_DT) * 0.5, -1, 1);
  const nextRoll = clamp(player.roll + (rollCmd * MAX_ROLL - player.roll) * rollFactor, -MAX_ROLL, MAX_ROLL);
  const bankTurn = Math.sin(nextRoll) * 0.72;
  const neededYawRate = hErr / FIXED_DT - bankTurn;
  const yawCtrl = clamp(neededYawRate / 0.95, -1, 1);

  // Refine roll if yaw is saturated
  const nextH = wrapAngle(player.heading + (yawCtrl * 0.95 + bankTurn) * FIXED_DT);

  return {
    ctrl: { pitch: pitchCtrl, roll: rollCmd, yaw: yawCtrl, throttle, fire: false, flare: false, afterburner },
    nextH,
    nextPitch,
  };
}

function predictNextPlayerPos(player, nextH, nextPitch, throttle, afterburner) {
  const maxSpeed = afterburner ? 405 : 315;
  const targetSpeed = 78 + throttle * (maxSpeed - 78);
  const acceleration = afterburner ? 108 : 74;
  let speed = player.speed + (targetSpeed - player.speed) * Math.min(1, acceleration * FIXED_DT / 100);
  speed -= Math.max(0, Math.abs(nextPitch) - 0.58) * 23 * FIXED_DT;
  speed = clamp(speed, 0, 430);
  const f = forward(nextH, nextPitch);
  return {
    pos: {
      x: player.position.x + f.x * speed * FIXED_DT,
      y: player.position.y + f.y * speed * FIXED_DT,
      z: player.position.z + f.z * speed * FIXED_DT,
    },
    speed,
  };
}

function willEnemyProjectileHitSoon(state, lookaheadTicks = 30) {
  if (state.flareUntil > state.time) return false;
  const p = state.player.position;
  for (const proj of state.projectiles) {
    if (proj.owner !== 'enemy') continue;
    const d = Math.hypot(proj.position.x - p.x, proj.position.y - p.y, proj.position.z - p.z);
    if (d < 440) {
      // Check if moving closer
      const toP_x = p.x - proj.position.x;
      const toP_y = p.y - proj.position.y;
      const toP_z = p.z - proj.position.z;
      const dotP = toP_x * proj.velocity.x + toP_y * proj.velocity.y + toP_z * proj.velocity.z;
      if (dotP > 0 && d < 320) return true;
    }
  }
  return false;
}

export function runTasCandidate(seed, order = [0, 1, 2], opts = {}) {
  const {
    radiusScale = 0.94,
    afterburner = true,
    throttle = 1.0,
    maxTicks = 1200,
    traj,
    earlyFire = true,
    flyTargetWhenIdle = 2, // fly toward farthest target (index 2) while waiting for TTL
    leadBias = 0,
  } = opts;

  const state = createFlight('intercept', seed);
  const actions = [];
  const inFlightHits = [0, 0, 0];
  let cursor = 0;

  for (let tick = 0; tick < maxTicks && state.status === 'flying'; tick++) {
    // Advance cursor past any target that already has 3 guaranteed lethal hits (in-flight or landed)
    while (cursor < order.length) {
      const tIdx = order[cursor];
      const tg = state.targets[tIdx];
      const neededHits = tg.alive ? Math.ceil(tg.health / HIT_DAMAGE) : 0;
      if (!tg.alive || inFlightHits[tIdx] >= neededHits) {
        cursor++;
      } else {
        break;
      }
    }

    const canFire = state.ammo > 0 && state.gunCooldown <= FIXED_DT + 1e-9;
    let activeIdx = cursor < order.length ? order[cursor] : flyTargetWhenIdle;

    // Estimate next player position with rough forward speed
    const approx = predictNextPlayerPos(state.player, state.player.heading, state.player.pitch, throttle, afterburner);
    const { aimH, aimP, tof } = solveAim(approx.pos, approx.speed, state.tick, traj, activeIdx);

    // If current target is out of TTL range, fly toward farthest alive/unassigned target
    const { ctrl, nextH, nextPitch } = invertAttitudeControls(
      state.player,
      aimH,
      aimP + leadBias,
      throttle,
      afterburner,
    );

    const exact = predictNextPlayerPos(state.player, nextH, nextPitch, throttle, afterburner);

    let fire = false;
    if (cursor < order.length && canFire) {
      const tIdx = order[cursor];
      const tg = state.targets[tIdx];
      const needed = tg.alive ? Math.ceil(tg.health / HIT_DAMAGE) : 0;
      if (inFlightHits[tIdx] < needed && (earlyFire || tof < BULLET_TTL * 0.96)) {
        // Test the actual quantized action values!
        const tempEnc = encodeAction({ ...ctrl, fire: true });
        const tempDec = decodeAction(tempEnc);
        const qPitch = clamp(
          state.player.pitch + (clamp(tempDec.pitch * 0.95, -MAX_PITCH, MAX_PITCH) - state.player.pitch) * Math.min(1, 4.2 * FIXED_DT),
          -MAX_PITCH,
          MAX_PITCH,
        );
        const qRoll = clamp(
          state.player.roll + (tempDec.roll * MAX_ROLL - state.player.roll) * Math.min(1, 5.8 * FIXED_DT),
          -MAX_ROLL,
          MAX_ROLL,
        );
        const qH = wrapAngle(state.player.heading + (tempDec.yaw * 0.95 + Math.sin(qRoll) * 0.72) * FIXED_DT);
        const qExact = predictNextPlayerPos(state.player, qH, qPitch, tempDec.throttle, tempDec.afterburner);

        const arrival = checkShotHitsTarget(qExact.pos, qH, qPitch, qExact.speed, state.tick, traj, tIdx, radiusScale);
        if (arrival > 0) {
          fire = true;
          inFlightHits[tIdx] += 1;
        }
      }
    }

    const flare = state.flares > 0 && willEnemyProjectileHitSoon(state);
    ctrl.fire = fire;
    ctrl.flare = flare;

    const enc = encodeAction(ctrl);
    actions.push(enc);
    stepFlight(state, decodeAction(enc), FIXED_DT);
  }

  return { state, actions };
}

function permutations(arr) {
  if (arr.length <= 1) return [arr];
  const res = [];
  for (let i = 0; i < arr.length; i++) {
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
    for (const p of permutations(rest)) res.push([arr[i], ...p]);
  }
  return res;
}

export function solveTas(seed) {
  const traj = predictTargetTrajectories(2600);
  const orders = permutations([0, 1, 2]);
  let best = null;
  let evals = 0;

  for (const order of orders) {
    for (const radiusScale of [0.92, 0.97, 0.995]) {
      for (const flyIdle of [0, 1, 2]) {
        evals++;
        const cand = runTasCandidate(seed, order, {
          radiusScale,
          afterburner: true,
          throttle: 1.0,
          maxTicks: 1000,
          traj,
          earlyFire: true,
          flyTargetWhenIdle: flyIdle,
        });
        const s = cand.state;
        const ok = s.status === 'won';
        const scoreTuple = ok
          ? [0, s.tick, -s.player.health, 180 - s.ammo, 6 - s.flares]
          : [1, -s.kills, s.tick, 0, 0];
        if (
          !best ||
          scoreTuple[0] < best.tuple[0] ||
          (scoreTuple[0] === best.tuple[0] && scoreTuple[1] < best.tuple[1]) ||
          (scoreTuple[0] === best.tuple[0] && scoreTuple[1] === best.tuple[1] && scoreTuple[2] < best.tuple[2]) ||
          (scoreTuple[0] === best.tuple[0] && scoreTuple[1] === best.tuple[1] && scoreTuple[2] === best.tuple[2] && scoreTuple[3] < best.tuple[3])
        ) {
          best = {
            tuple: scoreTuple,
            order,
            radiusScale,
            flyIdle,
            actions: cand.actions,
            state: s,
          };
        }
      }
    }
  }

  const levelId = `intercept_seed${seed}`;
  const run1 = replayActions('intercept', seed, best.actions, levelId);
  const run2 = replayActions('intercept', seed, best.actions, levelId);
  const doubleOk =
    run1.hashes.determinism_hash === run2.hashes.determinism_hash &&
    run1.hashes.actions_sha256 === run2.hashes.actions_sha256 &&
    run1.stats.finish_ticks === run2.stats.finish_ticks;

  return {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: best.actions,
    final_score: run1.stats.finish_ticks,
    frames_or_moves: run1.stats.finish_ticks,
    metric_label: 'finish_ticks',
    higher_is_better: false,
    determinism_hash: run1.hashes.determinism_hash,
    agent_id: 'tas_lead_intercept_perm_v1',
    verified_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    verified_double_run: doubleOk,
    notes: `Exact ballistic lead + attitude inversion + in-flight hit verification + all-6 target permutation search (order=${best.order.map((x) => x + 1).join('->')}, rScale=${best.radiusScale})`,
    extra: {
      mode: 'tas',
      ...run1.stats,
      actions_sha256: run1.hashes.actions_sha256,
      hit_accuracy:
        run1.stats.shots_fired > 0
          ? roundNum((run1.stats.kills * 3) / run1.stats.shots_fired, 4)
          : 0,
      solver: 'tas_lead_intercept_perm_v1',
      search_evals: evals,
      best_order: best.order.map((x) => x + 1),
      best_params: {
        radiusScale: best.radiusScale,
        flyTargetWhenIdle: best.flyIdle,
        afterburner: true,
        throttle: 1.0,
      },
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const seed = Number(process.argv[2] ?? 7);
  const out = process.argv[3];
  const rec = solveTas(seed);
  if (out) {
    fs.writeFileSync(out, JSON.stringify(rec));
    console.log(
      `Wrote ${out}: status=${rec.extra.status} ticks=${rec.final_score} (${rec.extra.finish_time_s}s) ` +
        `score=${rec.extra.score} kills=${rec.extra.kills}/${rec.extra.targets_total} ` +
        `shots=${rec.extra.shots_fired} acc=${(rec.extra.hit_accuracy * 100).toFixed(1)}% ` +
        `dmg=${rec.extra.damage_taken} flares=${rec.extra.flares_used} ` +
        `order=${rec.extra.best_order.join('->')} evals=${rec.extra.search_evals} ` +
        `double=${rec.verified_double_run} hash=${rec.determinism_hash.slice(0, 20)}...`,
    );
  } else {
    console.log(JSON.stringify(rec.extra, null, 2));
  }
}
