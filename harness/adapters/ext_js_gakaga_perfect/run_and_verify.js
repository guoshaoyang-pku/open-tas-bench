'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  createGakagaEnv,
  PINNED_SHA,
  TICK_RATE_HZ,
} = require('../ext_js_gakaga/adapter');

const ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(ROOT, 'submissions/runs');
const GAME_ID = 'ext_js_gakaga_perfect';
const SEEDS = [42, 99];

const CLEAR_TARGET = {
  level_id: 'save_earth_perfect_5000_nohit_noescape',
  description: 'Reach upstream goodending (score >= 5000), kills >= 100, escaped === 0, hits_taken === 0 (health === 90, first_death_tick === null) within max_ticks = 9000 (150s @ 60 Hz).',
  require_good_ending: true,
  min_score: 5000,
  min_kills: 100,
  max_escaped: 0,
  max_hits_taken: 0,
  require_zero_deaths: true,
  max_ticks: 9000,
};

function sha256Str(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

function isStrictSolved(s) {
  return (
    s.goodending === true &&
    s.score >= CLEAR_TARGET.min_score &&
    s.kills >= CLEAR_TARGET.min_kills &&
    s.escaped === CLEAR_TARGET.max_escaped &&
    s.hitsTaken === CLEAR_TARGET.max_hits_taken &&
    s.firstDeathTick === null &&
    s.tick <= CLEAR_TARGET.max_ticks
  );
}

// Improved deterministic intercept/dodging policy targeting zero escapes & zero hits.
// Uses only observable game state (no RNG/VM peeking).
// Key insight vs ext_js_gakaga/scripted_dodge_fire:
// - Upstream spawns enemies with x in [0, 423] and checks bullet.x in [ex, ex+30],
//   where bullet.x = player.x + 12. Clamping player.x <= W - 26 (398) makes
//   bullet.x <= 410, leaving enemies with ex in [411, 423] (~3.1% of spawns)
//   permanently unreachable! Because upstream has no right-edge clamp on player.x,
//   allowing player.x up to W - 1 (423) covers the entire enemy spawn band.
// - Prioritizes enemies by escape-margin slack (240 - e.y minus intercept time)
//   while maintaining strict 2-tick collision avoidance around every enemy hitbox.
function makeInterceptDodgeFirePolicy() {
  return function policy(state) {
    const p = state.player;
    const W = state.dims.width;
    const H = state.dims.height;
    const homeY = Math.min(212, H - 28);
    // Allow player.x up to W - 1 so bullet.x (= px + 12) can reach enemy.x in [411, 423].
    const maxPlayerX = W - 1;

    let targetEnemy = null;
    let bestCost = Infinity;
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      // Aim bullet at enemy center: px + 12 ~= ex + 15 => px = ex + 3.
      const aimX = Math.max(0, Math.min(maxPlayerX, e.x + 3));
      const distX = Math.abs(aimX - p.x);
      // Nearest-x sweep clears an entire wave in ~85-110 ticks before enemies
      // reach the bottom, preventing cross-screen oscillation on Wave 1.
      const cost = distX - Math.max(0, e.y) * 0.15;
      if (cost < bestCost) {
        bestCost = cost;
        targetEnemy = e;
      }
    }

    const targetX = targetEnemy
      ? Math.max(0, Math.min(maxPlayerX, targetEnemy.x + 3))
      : Math.floor(W / 2 - 12);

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

    let bestTok = 'F';
    let bestScore = -Infinity;

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const nx = Math.max(0, p.x + c.dx);
      const ny = Math.max(0, p.y + c.dy);

      let penalty = 0;
      if (nx > maxPlayerX + 3) penalty += 50000;
      if (ny > H - 28) penalty += 50000;

      for (let j = 0; j < state.enemies.length; j++) {
        const e = state.enemies[j];
        // Check t+1 and t+2 enemy positions to guarantee zero collisions.
        for (let stepAhead = 1; stepAhead <= 2; stepAhead++) {
          const ey = e.y + stepAhead;
          if (e.x < nx + 30 && e.x + 30 > nx && ey < ny + 32 && ey + 24 > ny) {
            penalty += stepAhead === 1 ? 200000 : 80000;
          }
          const dx = Math.abs((e.x + 13) - (nx + 13));
          const dy = Math.abs((ny + 14) - (ey + 10));
          if (dx < 36 && dy < 38) {
            penalty += (12000 / stepAhead) / Math.max(1, Math.hypot(dx, dy));
          }
        }
      }

      const alignScore = -Math.abs(nx - targetX) * 2.5 - Math.abs(ny - homeY) * 0.5;
      const total = alignScore - penalty;
      if (total > bestScore) {
        bestScore = total;
        bestTok = c.tok;
      }
    }

    return bestTok;
  };
}

function runEpisode(policyFactory, seed, maxTicks) {
  const env = createGakagaEnv({ seed, tickRateHz: TICK_RATE_HZ });
  const policyFn = policyFactory();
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

function runAndVerify(agentId, policyFactory, seed, notes) {
  const t0 = process.hrtime.bigint();
  const r1 = runEpisode(policyFactory, seed, CLEAR_TARGET.max_ticks);
  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
  const r2 = replayEpisode(r1.actions, seed);

  if (r1.digest !== r2.digest) {
    throw new Error(`Determinism mismatch for ${agentId} seed=${seed}: ${r1.digest} vs ${r2.digest}`);
  }
  if (r1.state.score !== r2.state.score || r1.state.tick !== r2.state.tick) {
    throw new Error(`State mismatch for ${agentId} seed=${seed}: score/tick diverged on replay`);
  }

  const s = r1.state;
  const solved = isStrictSolved(s);
  const actionsSha = sha256Str(JSON.stringify(r1.actions));

  const record = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: CLEAR_TARGET.level_id,
    rng_seed: seed,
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
      solved,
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
      actions_sha256: actionsSha,
      rng_type: 'LCG_1664525_1013904223',
      upstream_repo: 'https://github.com/gregfrazier/gakaga',
      reused_adapter: 'harness/adapters/ext_js_gakaga/adapter.js',
      assets_redistributed: false,
    },
  };

  const outPath = path.join(RUNS_DIR, `${GAME_ID}_${agentId}_seed${seed}.json`);
  fs.writeFileSync(outPath, JSON.stringify(record, null, 2) + '\n', 'utf8');

  return {
    outPath,
    record,
    summaryEntry: {
      name: `${agentId}_seed${seed}`,
      agent_id: agentId,
      agent_tier: 'solver',
      policy: agentId,
      seed,
      replay_file: path.relative(ROOT, outPath),
      solved,
      goodending: s.goodending,
      final_score: s.score,
      health_final: s.health,
      wave_count: s.waveCount,
      waves_cleared: s.wavesCleared,
      kills: s.kills,
      escaped: s.escaped,
      hits_taken: s.hitsTaken,
      first_hit_tick: s.firstHitTick,
      first_death_tick: s.firstDeathTick,
      frames_or_moves: s.tick,
      max_bullets_seen: s.maxBulletsSeen,
      actions_sha256: actionsSha,
      determinism_hash: r1.digest,
      verified_double_run: true,
      elapsed_sec: Number(elapsedSec.toFixed(4)),
    },
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const entries = [];
  for (const seed of SEEDS) {
    const res = runAndVerify(
      'intercept_dodge_fire',
      makeInterceptDodgeFirePolicy,
      seed,
      `Deterministic intercept/dodge policy with full [0, W-1] enemy-band coverage and escape-slack prioritization targeting strict ${CLEAR_TARGET.level_id} (seed=${seed}, 60 Hz Node VM).`
    );
    entries.push(res.summaryEntry);
  }

  const seedDiverged = entries[0].determinism_hash !== entries[1].determinism_hash;

  const summary = {
    game_id: GAME_ID,
    upstream_repo: 'https://github.com/gregfrazier/gakaga',
    commit_sha: PINNED_SHA,
    upstream_license: 'MIT',
    reused_adapter: 'harness/adapters/ext_js_gakaga/adapter.js (read-only)',
    level_id: CLEAR_TARGET.level_id,
    clear_target: CLEAR_TARGET,
    seeds: SEEDS,
    seed99_diverged: seedDiverged,
    tick_rate_hz: TICK_RATE_HZ,
    generated_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    runs: entries,
  };

  const summaryPath = path.join(__dirname, 'summary.json');
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

if (require.main === module) {
  main();
}
