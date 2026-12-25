import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createFlight,
  stepFlight,
  observe,
  localDecision,
  controlsForDecision,
  terrainHeight,
  forward,
} from './sim_bundle.mjs';

export const GAME_ID = 'ext_js_jev_flight_combat';
export const COMMIT_SHA = '1abc9449';
export const TICK_RATE_HZ = 60;
export const FIXED_DT = 1 / TICK_RATE_HZ;
export const MAX_TICKS = 60 * 60; // 60s safety cap

export function roundNum(v, decimals = 4) {
  const f = 10 ** decimals;
  const r = Math.round(v * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

export function encodeAction(c) {
  return [
    roundNum(c.pitch, 4),
    roundNum(c.roll, 4),
    roundNum(c.yaw, 4),
    roundNum(c.throttle, 4),
    c.fire ? 1 : 0,
    c.flare ? 1 : 0,
    c.afterburner ? 1 : 0,
  ];
}

export function decodeAction(a) {
  return {
    pitch: a[0],
    roll: a[1],
    yaw: a[2],
    throttle: a[3],
    fire: Boolean(a[4]),
    flare: Boolean(a[5]),
    afterburner: Boolean(a[6]),
  };
}

export function sha256(obj) {
  return 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

export function computeHashes(state, actions, levelId, seed) {
  const actionsSha = sha256(actions);
  const digestPayload = {
    game_id: GAME_ID,
    level_id: levelId,
    rng_seed: seed,
    tick: state.tick,
    status: state.status,
    score: state.score,
    kills: state.kills,
    ammo: state.ammo,
    flares: state.flares,
    player: {
      x: state.player.position.x,
      y: state.player.position.y,
      z: state.player.position.z,
      h: state.player.heading,
      p: state.player.pitch,
      r: state.player.roll,
      s: state.player.speed,
      hp: state.player.health,
    },
    targets: state.targets.map((t) => ({
      id: t.id,
      alive: t.alive,
      hp: t.health,
      x: t.position.x,
      y: t.position.y,
      z: t.position.z,
    })),
    projectiles_remaining: state.projectiles.length,
    actions_sha256: actionsSha,
  };
  return {
    actions_sha256: actionsSha,
    determinism_hash: sha256(digestPayload),
  };
}

export function replayActions(mission, seed, actions, levelId = `${mission}_seed${seed}`) {
  const state = createFlight(mission, seed);
  let shotsFired = 0;
  let flaresUsed = 0;
  let damageTaken = 0;
  let minAltitude = Infinity;
  let lastHp = state.player.health;
  let prevAmmo = state.ammo;
  let prevFlares = state.flares;

  for (let i = 0; i < actions.length; i++) {
    if (state.status !== 'flying') break;
    const ctrl = decodeAction(actions[i]);
    stepFlight(state, ctrl, FIXED_DT);
    if (state.ammo < prevAmmo) {
      shotsFired += prevAmmo - state.ammo;
      prevAmmo = state.ammo;
    }
    if (state.flares < prevFlares) {
      flaresUsed += prevFlares - state.flares;
      prevFlares = state.flares;
    }
    if (state.player.health < lastHp) {
      damageTaken += lastHp - state.player.health;
      lastHp = state.player.health;
    }
    const agl = state.player.position.y - terrainHeight(state.player.position.x, state.player.position.z);
    if (agl < minAltitude) minAltitude = agl;
  }

  const hashes = computeHashes(state, actions, levelId, seed);
  return {
    state,
    hashes,
    stats: {
      mission,
      status: state.status,
      won: state.status === 'won',
      crashed: state.status === 'crashed',
      finish_ticks: state.tick,
      finish_time_s: roundNum(state.tick / TICK_RATE_HZ, 4),
      score: state.score,
      kills: state.kills,
      targets_total: state.targets.length,
      shots_fired: shotsFired,
      ammo_remaining: state.ammo,
      flares_used: flaresUsed,
      flares_remaining: state.flares,
      damage_taken: damageTaken,
      final_health: state.player.health,
      min_altitude_m: roundNum(minAltitude, 2),
      deaths: state.status === 'crashed' ? 1 : 0,
    },
  };
}

export function runBaseline(mission, seed, maxTicks = MAX_TICKS) {
  const state = createFlight(mission, seed);
  const actions = [];
  for (let t = 0; t < maxTicks && state.status === 'flying'; t++) {
    const obs = observe(state);
    const dec = localDecision(obs);
    const rawCtrl = controlsForDecision(state, dec);
    const enc = encodeAction(rawCtrl);
    actions.push(enc);
    stepFlight(state, decodeAction(enc), FIXED_DT);
  }
  const levelId = `${mission}_seed${seed}`;
  const run1 = replayActions(mission, seed, actions, levelId);
  const run2 = replayActions(mission, seed, actions, levelId);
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
    actions,
    final_score: run1.stats.finish_ticks,
    frames_or_moves: run1.stats.finish_ticks,
    metric_label: 'finish_ticks',
    higher_is_better: false,
    determinism_hash: run1.hashes.determinism_hash,
    agent_id: 'baseline_local_ai',
    verified_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    verified_double_run: doubleOk,
    notes: `Built-in localDecision + controlsForDecision on ${mission} seed=${seed}`,
    extra: {
      mode: 'baseline',
      ...run1.stats,
      actions_sha256: run1.hashes.actions_sha256,
      hit_accuracy:
        run1.stats.shots_fired > 0
          ? roundNum((run1.stats.kills * 3) / run1.stats.shots_fired, 4)
          : 0,
    },
  };
}

export function verifyReplayFile(filePath) {
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const mission = data.extra?.mission || (String(data.level_id).startsWith('freeflight') ? 'freeflight' : 'intercept');
  const seed = data.rng_seed;
  const run1 = replayActions(mission, seed, data.actions, data.level_id);
  const run2 = replayActions(mission, seed, data.actions, data.level_id);
  const ok1 = run1.hashes.determinism_hash === data.determinism_hash;
  const ok2 = run2.hashes.determinism_hash === data.determinism_hash;
  const okAct = run1.hashes.actions_sha256 === data.extra?.actions_sha256;
  const okScore = run1.stats.finish_ticks === data.final_score;
  const ok = ok1 && ok2 && okAct && okScore;
  return {
    file: path.basename(filePath),
    ok,
    determinism_match: ok1 && ok2,
    actions_sha_match: okAct,
    score_match: okScore,
    expected_hash: data.determinism_hash,
    actual_hash: run1.hashes.determinism_hash,
    stats: run1.stats,
  };
}

// CLI entry point
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cmd = process.argv[2] || 'help';
  if (cmd === 'baseline') {
    const mission = process.argv[3] || 'intercept';
    const seed = Number(process.argv[4] ?? 7);
    const out = process.argv[5];
    const rec = runBaseline(mission, seed);
    if (out) {
      fs.writeFileSync(out, JSON.stringify(rec));
      console.log(`Wrote ${out}: status=${rec.extra.status} ticks=${rec.final_score} (${rec.extra.finish_time_s}s) score=${rec.extra.score} kills=${rec.extra.kills}/${rec.extra.targets_total} shots=${rec.extra.shots_fired} dmg=${rec.extra.damage_taken} flares=${rec.extra.flares_used} double=${rec.verified_double_run} hash=${rec.determinism_hash.slice(0, 20)}...`);
    } else {
      console.log(JSON.stringify(rec.extra, null, 2));
    }
  } else if (cmd === 'verify') {
    const files = process.argv.slice(3);
    let allOk = true;
    for (const f of files) {
      const res = verifyReplayFile(f);
      console.log(JSON.stringify(res));
      if (!res.ok) allOk = false;
    }
    process.exit(allOk ? 0 : 1);
  } else {
    console.log('Usage: node adapter.mjs baseline <mission> <seed> [out.json] | verify <file.json>...');
  }
}
