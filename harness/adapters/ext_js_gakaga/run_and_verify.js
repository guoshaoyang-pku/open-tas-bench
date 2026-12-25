'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  createGakagaEnv,
  CLEAR_TARGET,
  PINNED_SHA,
  TICK_RATE_HZ,
} = require('./adapter');

const ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(ROOT, 'submissions/runs');
const SEED = 42;
const DIVERGENCE_SEED = 99;
const GAME_ID = 'ext_js_gakaga';

function sha256Str(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

function noopPolicy() {
  return 'N';
}

// Lightweight single-step reactive dodging & firing policy.
// Aligns horizontally with the lowest (most urgent) enemy to shoot it down,
// while dodging away from any nearby enemy intersecting the player hitbox.
function scriptedDodgeFirePolicy(state) {
  const p = state.player;
  const W = state.dims.width;
  const H = state.dims.height;

  // Pick the most urgent enemy (highest y, closest to reaching bottom or player)
  let targetEnemy = null;
  for (const e of state.enemies) {
    if (!targetEnemy || e.y > targetEnemy.y) {
      targetEnemy = e;
    }
  }

  // Evaluate candidate actions (1-step reactive lookahead)
  const candidates = [
    { tok: 'F', dx: 0, dy: 0 },
    { tok: 'LF', dx: -5, dy: 0 },
    { tok: 'RF', dx: 5, dy: 0 },
    { tok: 'UF', dx: 0, dy: -5 },
    { tok: 'DF', dx: 0, dy: 5 },
    { tok: 'ULF', dx: -5, dy: -5 },
    { tok: 'URF', dx: 5, dy: -5 },
    { tok: 'DLF', dx: -5, dy: 5 },
    { tok: 'DRF', dx: 5, dy: 5 },
  ];

  // Stay near bottom lane y ~ 195 so bullets cover full vertical screen,
  // and within x in [0, W - 30] (upstream lacks right/bottom clamping!).
  const homeY = Math.min(195, H - 45);
  const targetX = targetEnemy ? (targetEnemy.x + 2) : (W / 2 - 12);

  let bestTok = 'F';
  let bestScore = -Infinity;

  for (const c of candidates) {
    const nx = Math.max(0, p.x + c.dx);
    const ny = Math.max(0, p.y + c.dy);

    let penalty = 0;
    // Soft bounds to keep ship inside visible 424x240 canvas
    if (nx > W - 26) penalty += 50000;
    if (ny > H - 28) penalty += 50000;

    // Dodge enemies (upstream player hitbox: [px, px+26] x [py, py+28], enemy: [ex, ex+26] x [ey, ey+20])
    for (const e of state.enemies) {
      const eyNext = e.y + 1;
      const dx = Math.abs((e.x + 13) - (nx + 13));
      const dy = (ny + 14) - (eyNext + 10);
      if (dx < 34 && Math.abs(dy) < 36) {
        penalty += 20000 / (Math.max(1, Math.hypot(dx, dy)));
      }
      if (e.x < nx + 30 && e.x + 30 > nx && eyNext < ny + 32 && eyNext + 24 > ny) {
        penalty += 100000;
      }
    }

    // Mild alignment with target enemy X (bullet spawns at px + 12, hits [ex, ex + 30])
    const alignBonus = -Math.abs((nx + 12) - (targetX + 13)) * 1.2 - Math.abs(ny - homeY) * 0.4;
    const score = alignBonus - penalty;
    if (score > bestScore) {
      bestScore = score;
      bestTok = c.tok;
    }
  }

  return bestTok;
}

function runEpisode(policyFn, seed, maxTicks) {
  const env = createGakagaEnv({ seed, tickRateHz: TICK_RATE_HZ });
  const actions = [];
  let state = env.getState();

  while (state.tick < maxTicks && state.gamerunning) {
    const act = policyFn(state);
    actions.push(act);
    state = env.step(act);
  }

  const digest = env.stateDigest();
  return { state, actions, digest };
}

function replayEpisode(actions, seed) {
  const env = createGakagaEnv({ seed, tickRateHz: TICK_RATE_HZ });
  let state = env.getState();
  for (let i = 0; i < actions.length; i++) {
    state = env.step(actions[i]);
  }
  const digest = env.stateDigest();
  return { state, digest };
}

function runAndVerify(agentId, policyFn, notes) {
  const r1 = runEpisode(policyFn, SEED, CLEAR_TARGET.max_ticks);
  const r2 = replayEpisode(r1.actions, SEED);

  if (r1.digest !== r2.digest) {
    throw new Error(`Determinism mismatch for ${agentId}: ${r1.digest} vs ${r2.digest}`);
  }
  if (r1.state.score !== r2.state.score || r1.state.tick !== r2.state.tick) {
    throw new Error(`State mismatch for ${agentId}: score/tick diverged on replay`);
  }

  // Divergence check on seed=99
  const div = runEpisode(policyFn, DIVERGENCE_SEED, Math.min(CLEAR_TARGET.max_ticks, r1.state.tick));
  const seedDiverged = div.digest !== r1.digest;

  const s = r1.state;
  const record = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: CLEAR_TARGET.level_id,
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    actions: r1.actions,
    final_score: s.score,
    frames_or_moves: s.tick,
    metric_label: 'score',
    higher_is_better: true,
    determinism_hash: r1.digest,
    agent_id: agentId,
    verified_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    verified_double_run: true,
    notes,
    extra: {
      solved: s.solved,
      clear_target: CLEAR_TARGET,
      goodending: s.goodending,
      game_over: s.gameOver,
      health_final: s.health,
      wave_count: s.waveCount,
      waves_cleared: s.wavesCleared,
      kills: s.kills,
      escaped: s.escaped,
      hits_taken: s.hitsTaken,
      first_hit_tick: s.firstHitTick,
      first_death_tick: s.firstDeathTick,
      max_bullets_seen: s.maxBulletsSeen,
      max_enemies_seen: s.maxEnemiesSeen,
      seed99_diverged: seedDiverged,
      seed99_digest: div.digest,
      seed99_score: div.state.score,
      seed99_ticks: div.state.tick,
      actions_sha256: sha256Str(JSON.stringify(r1.actions)),
      rng_type: 'LCG_1664525_1013904223',
      upstream_repo: 'https://github.com/gregfrazier/gakaga',
      assets_redistributed: false,
    },
  };

  const outPath = path.join(RUNS_DIR, `${GAME_ID}_${agentId}_seed${SEED}.json`);
  fs.writeFileSync(outPath, JSON.stringify(record, null, 2) + '\n', 'utf8');
  return { outPath, record };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const results = [];
  results.push(runAndVerify(
    'baseline_noop',
    noopPolicy,
    `No-op baseline on strict hard target (${CLEAR_TARGET.level_id}, seed=${SEED}, 60 Hz Node VM).`
  ));
  results.push(runAndVerify(
    'scripted_dodge_fire',
    scriptedDodgeFirePolicy,
    `Lightweight single-step reactive dodging + auto-fire heuristic on strict hard target (${CLEAR_TARGET.level_id}, seed=${SEED}, 60 Hz Node VM).`
  ));

  const summary = results.map(({ outPath, record }) => ({
    file: path.relative(ROOT, outPath),
    agent_id: record.agent_id,
    solved: record.extra.solved,
    goodending: record.extra.goodending,
    final_score: record.final_score,
    health_final: record.extra.health_final,
    wave_count: record.extra.wave_count,
    waves_cleared: record.extra.waves_cleared,
    kills: record.extra.kills,
    escaped: record.extra.escaped,
    hits_taken: record.extra.hits_taken,
    first_hit_tick: record.extra.first_hit_tick,
    first_death_tick: record.extra.first_death_tick,
    frames_or_moves: record.frames_or_moves,
    max_bullets_seen: record.extra.max_bullets_seen,
    seed99_diverged: record.extra.seed99_diverged,
    seed99_score: record.extra.seed99_score,
    seed99_ticks: record.extra.seed99_ticks,
    determinism_hash: record.determinism_hash,
    verified_double_run: record.verified_double_run,
  }));

  console.log(JSON.stringify(summary, null, 2));
}

if (require.main === module) {
  main();
}
