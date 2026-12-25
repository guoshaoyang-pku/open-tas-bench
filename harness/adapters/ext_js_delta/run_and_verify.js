'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  createDeltaEnv,
  CLEAR_TARGET,
  PINNED_SHA,
  TICK_RATE_HZ,
} = require('./adapter');

const ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(ROOT, 'submissions/runs');
const SEED = 42;
const GAME_ID = 'ext_js_delta';

function sha256Str(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

function noopPolicy() {
  return 'N';
}

// Lightweight scripted dodging & firing policy (non-search, single-step reactive heuristic).
// Evaluates candidate movement directions against nearby enemy bullets, aliens, and rock hazards,
// and biases toward a safe mid-screen firing lane aligned with the closest ahead alien.
function scriptedDodgeFirePolicy(state) {
  const p = state.player;
  const cx = p.x + p.w / 2;
  const cy = p.y + p.h / 2;

  const dt = 1 / TICK_RATE_HZ;
  const hSpeed = 200;
  const vSpeed = 300;
  const candidates = [
    { tok: 'F', dx: 0, dy: 0 },
    { tok: 'UF', dx: 0, dy: -vSpeed },
    { tok: 'DF', dx: 0, dy: vSpeed },
    { tok: 'LF', dx: -hSpeed, dy: 0 },
    { tok: 'RF', dx: hSpeed, dy: 0 },
    { tok: 'ULF', dx: -hSpeed, dy: -vSpeed },
    { tok: 'URF', dx: hSpeed, dy: -vSpeed },
    { tok: 'DLF', dx: -hSpeed, dy: vSpeed },
    { tok: 'DRF', dx: hSpeed, dy: vSpeed },
  ];

  // Choose target Y: nearest living alien ahead of the player, else vertical center
  let targetY = 384;
  let bestAlienDist = Infinity;
  for (const a of state.aliens) {
    if (a.x + a.w >= p.x) {
      const dist = (a.x - p.x) + Math.abs((a.y + a.h / 2) - cy) * 0.5;
      if (dist < bestAlienDist) {
        bestAlienDist = dist;
        targetY = a.y + a.h / 2;
      }
    }
  }
  const targetX = 110; // slightly left of center for maximum reaction time to bullets

  let bestTok = 'F';
  let bestScore = -Infinity;

  for (const c of candidates) {
    const nx = Math.max(p.minx, Math.min(p.maxx, p.x + c.dx * dt));
    const ny = Math.max(p.miny, Math.min(p.maxy, p.y + c.dy * dt));
    const ncx = nx + p.w / 2;
    const ncy = ny + p.h / 2;

    let penalty = 0;

    // 1. Enemy bullets (lookahead 1..8 ticks)
    for (const b of state.bullets) {
      if (b.player) continue;
      for (const k of [1, 2, 4, 6, 8]) {
        const bx = b.x + b.speed * dt * k + b.size / 2;
        const by = b.y + b.size / 2;
        const dx = Math.abs(bx - ncx);
        const dy = Math.abs(by - ncy);
        const hitX = (p.w / 2 + b.size / 2 + 12);
        const hitY = (p.h / 2 + b.size / 2 + 16);
        if (dx < hitX && dy < hitY) {
          penalty += (12000 / k);
        } else if (dx < 260 && dy < 70 && b.speed < 0 && bx > ncx - 20) {
          penalty += (1200 / (dy + 12)) * (1 - dx / 260);
        }
      }
    }

    // 2. Aliens collision avoidance
    for (const a of state.aliens) {
      const acx = a.x + a.w / 2 + a.dx * dt * 3;
      const acy = a.y + a.h / 2 + a.dy * dt * 3;
      const dx = Math.abs(acx - ncx);
      const dy = Math.abs(acy - ncy);
      if (dx < (p.w + a.w) * 0.5 + 24 && dy < (p.h + a.h) * 0.5 + 24) {
        penalty += 5000;
      }
    }

    // 3. Rock hazard avoidance (stay well out of top/bottom rock corridors)
    for (const r of state.rocks) {
      const rx1 = r.x + r.hx - 80;
      const rx2 = r.x + r.w - r.hx + 40;
      if (ncx >= rx1 && ncx <= rx2) {
        const ryTop = r.top ? (r.y + r.h - r.hy + 28) : -100;
        const ryBot = r.top ? 9999 : (r.y + r.hy - 28);
        if (r.top && ny < ryTop) penalty += 20000;
        if (!r.top && ny + p.h > ryBot) penalty += 20000;
      }
    }
    if (state.rocksEnabled) {
      if (ny < 120) penalty += 1500;
      if (ny + p.h > 768 - 120) penalty += 1500;
    }

    // 4. Mild attraction to safe X lane & target alien Y for shooting
    const alignBonus = -Math.abs(ncy - targetY) * 0.35 - Math.abs(ncx - targetX) * 0.2;
    const score = alignBonus - penalty;
    if (score > bestScore) {
      bestScore = score;
      bestTok = c.tok;
    }
  }

  return bestTok;
}

function runEpisode(policyFn, seed, maxTicks) {
  const env = createDeltaEnv({ seed, tickRateHz: TICK_RATE_HZ });
  const actions = [];
  let state = env.getState();

  while (state.tick < maxTicks && !state.gameOver && !state.solved) {
    const act = policyFn(state);
    actions.push(act);
    state = env.step(act);
  }

  const digest = env.stateDigest();
  return { state, actions, digest };
}

function replayEpisode(actions, seed) {
  const env = createDeltaEnv({ seed, tickRateHz: TICK_RATE_HZ });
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
      kills: s.kills,
      lives_remaining: s.lives,
      game_over: s.gameOver,
      wave_index_final: s.waveIndex,
      wave_loops_completed: s.waveLoops,
      total_waves_cleared: s.totalWavesCleared,
      max_wave_reached: s.maxWaveReached,
      first_death_tick: s.firstDeathTick,
      death_ticks: s.deathTicks,
      max_enemy_bullets_seen: s.maxBulletsEnemySeen,
      max_aliens_seen: s.maxAliensSeen,
      actions_sha256: sha256Str(JSON.stringify(r1.actions)),
      rng_type: 'LCG_1664525_1013904223',
      upstream_repo: 'https://github.com/jakesgordon/javascript-delta',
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
    final_score: record.final_score,
    kills: record.extra.kills,
    lives_remaining: record.extra.lives_remaining,
    frames_or_moves: record.frames_or_moves,
    wave_loops_completed: record.extra.wave_loops_completed,
    total_waves_cleared: record.extra.total_waves_cleared,
    max_wave_reached: record.extra.max_wave_reached,
    first_death_tick: record.extra.first_death_tick,
    death_ticks: record.extra.death_ticks,
    max_enemy_bullets_seen: record.extra.max_enemy_bullets_seen,
    determinism_hash: record.determinism_hash,
    verified_double_run: record.verified_double_run,
  }));

  console.log(JSON.stringify(summary, null, 2));
}

if (require.main === module) {
  main();
}
