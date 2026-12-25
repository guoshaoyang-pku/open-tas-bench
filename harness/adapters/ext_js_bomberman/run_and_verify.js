'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  createBombermanEnv,
  CLEAR_TARGET,
  PINNED_SHA,
  TICK_RATE_HZ,
  TILE_SIZE,
  CANVAS_W,
  CANVAS_H,
} = require('./adapter');

const ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(ROOT, 'submissions/runs');
const SEED = 42;
const GAME_ID = 'ext_js_bomberman';

function sha256Str(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

function noopPolicy() {
  return 'N';
}

function rectBlocked(nx, ny, w, h, blocks, breakables) {
  if (nx < 3 || ny < 3 || nx + w > CANVAS_W - 2 || ny + h > CANVAS_H - 2) return true;
  for (const b of blocks) {
    if (nx < b.x + TILE_SIZE && nx + w > b.x && ny < b.y + TILE_SIZE && ny + h > b.y) return true;
  }
  for (const b of breakables) {
    if (nx < b.x + TILE_SIZE && nx + w > b.x && ny < b.y + TILE_SIZE && ny + h > b.y) return true;
  }
  return false;
}

function dangerAt(cx, cy, bombs) {
  let d = 0;
  for (const h of bombs) {
    const bx = h.tileX + 35;
    const by = h.tileY + 35;
    const dx = Math.abs(cx - bx);
    const dy = Math.abs(cy - by);
    const urgency = 1 / Math.max(8, h.ticksLeft);
    // Upstream Explosion covers center tile (70x70) + 1 tile (70px) in each cardinal direction
    if (dx < 45 && dy < 120) {
      d += (120 - dy) * 20 * urgency + 500 * urgency;
    }
    if (dy < 45 && dx < 120) {
      d += (120 - dx) * 20 * urgency + 500 * urgency;
    }
  }
  return d;
}

// Lightweight scripted bomb-and-retreat heuristic (non-search, single-step reactive).
function makeScriptedBombRetreatPolicy() {
  let lastPlantTick = -999;

  return function scriptedBombRetreatPolicy(state) {
    const p1 = state.playerOne;
    const curDanger = dangerAt(p1.cx, p1.cy, state.activeBombs);
    const dirs = [
      { tok: 'U', dx: 0, dy: -p1.speed },
      { tok: 'D', dx: 0, dy: p1.speed },
      { tok: 'L', dx: -p1.speed, dy: 0 },
      { tok: 'R', dx: p1.speed, dy: 0 },
      { tok: 'N', dx: 0, dy: 0 },
    ];

    // 1. If in blast zone of any active bomb, retreat to safest neighboring position
    if (curDanger > 0.25) {
      let bestTok = 'N';
      let bestScore = -Infinity;
      for (const c of dirs) {
        const nx = p1.x + c.dx;
        const ny = p1.y + c.dy;
        if (c.tok !== 'N' && rectBlocked(nx, ny, p1.width, p1.height, state.blocks, state.breakableSample)) {
          continue;
        }
        const ncx = nx + p1.width / 2;
        const ncy = ny + p1.height / 2;
        const d = dangerAt(ncx, ncy, state.activeBombs);
        const s = -d * 10 + (c.tok === 'N' ? -0.05 : 0);
        if (s > bestScore) {
          bestScore = s;
          bestTok = c.tok;
        }
      }
      return bestTok;
    }

    // 2. Find nearest breakable block or rival P2
    let targetX = state.playerTwo.cx;
    let targetY = state.playerTwo.cy;
    let minDist = Math.abs(targetX - p1.cx) + Math.abs(targetY - p1.cy);
    for (const b of state.breakableSample) {
      const bx = b.x + 35;
      const by = b.y + 35;
      const dist = Math.abs(bx - p1.cx) + Math.abs(by - p1.cy);
      if (dist < minDist) {
        minDist = dist;
        targetX = bx;
        targetY = by;
      }
    }

    // 3. Plant bomb when adjacent to breakable block or rival P2 (with cooldown)
    const p1OwnBombs = state.activeBombs.filter(h => h.source === 'p1').length;
    if (minDist <= 105 && p1OwnBombs === 0 && (state.tick - lastPlantTick) >= 120) {
      lastPlantTick = state.tick;
      return 'B';
    }

    // 4. Steer greedily toward target along unblocked lane
    let bestTok = 'N';
    let bestScore = -Infinity;
    for (const c of dirs) {
      if (c.tok === 'N') continue;
      const nx = p1.x + c.dx;
      const ny = p1.y + c.dy;
      if (rectBlocked(nx, ny, p1.width, p1.height, state.blocks, state.breakableSample)) continue;
      const ncx = nx + p1.width / 2;
      const ncy = ny + p1.height / 2;
      const dist = Math.abs(ncx - targetX) + Math.abs(ncy - targetY);
      const d = dangerAt(ncx, ncy, state.activeBombs);
      const s = -dist - d * 50;
      if (s > bestScore) {
        bestScore = s;
        bestTok = c.tok;
      }
    }
    return bestTok;
  };
}

function runEpisode(policyFn, seed, maxTicks) {
  const env = createBombermanEnv({ seed, tickRateHz: TICK_RATE_HZ });
  const actions = [];
  let state = env.getState();

  while (state.tick < maxTicks && state.play && !state.solved) {
    const act = policyFn(state);
    actions.push(act);
    state = env.step(act);
  }

  const digest = env.stateDigest();
  return { state, actions, digest, upstreamClasses: env.upstreamClasses };
}

function replayEpisode(actions, seed) {
  const env = createBombermanEnv({ seed, tickRateHz: TICK_RATE_HZ });
  let state = env.getState();
  for (let i = 0; i < actions.length; i++) {
    state = env.step(actions[i]);
  }
  const digest = env.stateDigest();
  return { state, digest };
}

function runAndVerify(agentId, policyFactory, notes) {
  const r1 = runEpisode(policyFactory(), SEED, CLEAR_TARGET.max_ticks);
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
      blocks_total: s.blocksTotal,
      blocks_remaining: s.blocksRemaining,
      blocks_destroyed: s.blocksDestroyed,
      enemy_ko: s.enemyKo,
      explosions_triggered: s.explosionsTriggered,
      p1_bombs_planted: s.p1BombsPlanted,
      p2_bombs_planted: s.p2BombsPlanted,
      hazard_bombs_planted: s.hazardBombsPlanted,
      alive_end: s.playerOne.alive,
      first_death_tick: s.firstDeathTick,
      p2_death_tick: s.p2DeathTick,
      time_left: s.timeLeft,
      game_over: !s.play,
      upstream_player_one_score: s.playerOneScoreUpstream,
      upstream_player_two_score: s.playerTwoScoreUpstream,
      upstream_classes: r1.upstreamClasses,
      actions_sha256: sha256Str(JSON.stringify(r1.actions)),
      rng_type: 'LCG_1664525_1013904223',
      upstream_repo: 'https://github.com/roscalabrin/bomberman',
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
    () => noopPolicy,
    `No-op baseline on strict hard dense blast maze (${CLEAR_TARGET.level_id}, seed=${SEED}, 60 Hz Node VM).`
  ));
  results.push(runAndVerify(
    'scripted_bomb_retreat',
    () => makeScriptedBombRetreatPolicy(),
    `Lightweight single-step scripted bomb-and-retreat heuristic on strict hard dense blast maze (${CLEAR_TARGET.level_id}, seed=${SEED}, 60 Hz Node VM).`
  ));

  const summary = results.map(({ outPath, record }) => ({
    file: path.relative(ROOT, outPath),
    agent_id: record.agent_id,
    solved: record.extra.solved,
    final_score: record.final_score,
    blocks_destroyed: record.extra.blocks_destroyed,
    blocks_total: record.extra.blocks_total,
    enemy_ko: record.extra.enemy_ko,
    explosions_triggered: record.extra.explosions_triggered,
    p1_bombs_planted: record.extra.p1_bombs_planted,
    hazard_bombs_planted: record.extra.hazard_bombs_planted,
    alive_end: record.extra.alive_end,
    first_death_tick: record.extra.first_death_tick,
    p2_death_tick: record.extra.p2_death_tick,
    frames_or_moves: record.frames_or_moves,
    determinism_hash: record.determinism_hash,
    verified_double_run: record.verified_double_run,
  }));

  console.log(JSON.stringify(summary, null, 2));
}

if (require.main === module) {
  main();
}
