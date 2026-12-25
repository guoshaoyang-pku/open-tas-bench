'use strict';

const fs = require('fs');
const path = require('path');
const {
  createDungeonCrawlEnv,
  PINNED_SHA,
  TICK_RATE_HZ,
} = require('./adapter');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions/runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');

const GAME_ID = 'ext_html_dungeon_crawl';
const LEVEL_ID = 'floor5_coins50_clear';
const SEED_PRIMARY = 42;
const SEED_DIVERGENCE = 99;
const MAX_TICKS = 1500;
const TARGET_LEVEL = 5;
const TARGET_COINS = 50;

const DIRS = [
  { tok: 'U', dx: 0, dy: -1 },
  { tok: 'R', dx: 1, dy: 0 },
  { tok: 'D', dx: 0, dy: 1 },
  { tok: 'L', dx: -1, dy: 0 },
];

function isSolved(st) {
  return !st.dead && st.level >= TARGET_LEVEL && st.coins >= TARGET_COINS;
}

function bfsNextToken(vis, isGoal, avoidEnemies) {
  const { player, visMap, mapWidth, mapHeight, enemies } = vis;
  const enemySet = new Set(enemies.map((e) => `${e.x},${e.y}`));
  const seen = new Set([`${player.x},${player.y}`]);
  const q = [{ x: player.x, y: player.y, firstTok: null }];
  while (q.length > 0) {
    const cur = q.shift();
    for (const d of DIRS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (nx < 0 || ny < 0 || nx >= mapWidth || ny >= mapHeight) continue;
      const key = `${nx},${ny}`;
      if (seen.has(key)) continue;
      if (visMap[ny][nx] !== 0) continue; // respect fog (-1) and walls (1)
      const firstTok = cur.firstTok || d.tok;
      if (isGoal(nx, ny)) return firstTok;
      if (avoidEnemies && enemySet.has(key)) continue;
      seen.add(key);
      q.push({ x: nx, y: ny, firstTok });
    }
  }
  return null;
}

function makeBaselineNoopPolicy() {
  return () => 'N';
}

function makeScriptedFogExplorerPolicy() {
  let stepIdx = 0;
  let lastLevel = -1;
  let visited = new Set();

  return (env) => {
    const vis = env.getVisibleState();
    const { player, visMap, mapWidth, mapHeight, chests, potionsOnMap, stairs, enemies, potionsInv } = vis;
    if (vis.level !== lastLevel) {
      lastLevel = vis.level;
      visited = new Set();
    }
    visited.add(`${player.x},${player.y}`);

    const maxHp = 12 + Math.floor((vis.level - 1) / 2);

    // 1. Heal if wounded and carrying a potion
    if (potionsInv > 0 && player.hp <= Math.max(5, maxHp - 7)) {
      return 'P';
    }

    // 2. Attack adjacent visible enemy
    for (const d of DIRS) {
      const nx = player.x + d.dx;
      const ny = player.y + d.dy;
      if (enemies.some((e) => e.x === nx && e.y === ny)) {
        return d.tok;
      }
    }

    // 3. Collect visible chest
    if (chests.length > 0) {
      const chestSet = new Set(chests.map((c) => `${c.x},${c.y}`));
      const tok = bfsNextToken(vis, (x, y) => chestSet.has(`${x},${y}`), true)
        || bfsNextToken(vis, (x, y) => chestSet.has(`${x},${y}`), false);
      if (tok) return tok;
    }

    // 4. Collect visible potion if inventory not full
    if (potionsInv < 3 && potionsOnMap.length > 0) {
      const potSet = new Set(potionsOnMap.map((p) => `${p.x},${p.y}`));
      const tok = bfsNextToken(vis, (x, y) => potSet.has(`${x},${y}`), true);
      if (tok) return tok;
    }

    // 5. Descend stairs if visible (unless we have reached level >= TARGET_LEVEL and still need coins)
    if (stairs && vis.level < TARGET_LEVEL) {
      const tok = bfsNextToken(vis, (x, y) => x === stairs.x && y === stairs.y, true)
        || bfsNextToken(vis, (x, y) => x === stairs.x && y === stairs.y, false);
      if (tok) return tok;
    }

    // 6. Explore nearest unvisited revealed floor cell
    const isUnvisitedFloor = (x, y) => !visited.has(`${x},${y}`);
    const tokExplore = bfsNextToken(vis, isUnvisitedFloor, true)
      || bfsNextToken(vis, isUnvisitedFloor, false);
    if (tokExplore) return tokExplore;

    // 7. Descend stairs even at/above target level if floor is fully explored
    if (stairs) {
      const tok = bfsNextToken(vis, (x, y) => x === stairs.x && y === stairs.y, false);
      if (tok) return tok;
    }

    // 8. Engage any visible enemy
    if (enemies.length > 0) {
      const enemySet = new Set(enemies.map((e) => `${e.x},${e.y}`));
      const tok = bfsNextToken(vis, (x, y) => enemySet.has(`${x},${y}`), false);
      if (tok) return tok;
    }

    // 9. Last resort: deterministic cardinal step
    const d = DIRS[stepIdx++ % DIRS.length];
    return d.tok;
  };
}

function runEpisode(seed, policy) {
  const env = createDungeonCrawlEnv(seed);
  const actions = [];
  let st = env.getState();

  for (let i = 0; i < MAX_TICKS; i++) {
    if (st.dead || isSolved(st)) break;
    const action = policy(env, st);
    actions.push(action);
    st = env.step(action);
  }

  return {
    actions,
    state: st,
    hash: env.getDeterminismHash(actions),
    traceDigest: env.getTraceDigest(),
  };
}

function replayEpisode(seed, actions) {
  const env = createDungeonCrawlEnv(seed);
  let st = env.getState();
  for (const action of actions) {
    if (st.dead) break;
    st = env.step(action);
  }
  return {
    state: st,
    hash: env.getDeterminismHash(actions),
    traceDigest: env.getTraceDigest(),
  };
}

function verifyAndBuildReplay(agentId, seed, policy, notes) {
  const run1 = runEpisode(seed, policy);
  const run2 = replayEpisode(seed, run1.actions);

  const checks = {
    hashMatch: run1.hash === run2.hash,
    traceMatch: run1.traceDigest === run2.traceDigest,
    scoreMatch: run1.state.progressScore === run2.state.progressScore,
    tickMatch: run1.state.tick === run2.state.tick,
    levelMatch: run1.state.level === run2.state.level,
    coinsMatch: run1.state.coins === run2.state.coins,
    hpMatch: run1.state.player.hp === run2.state.player.hp,
    deathTickMatch: run1.state.deathTick === run2.state.deathTick,
  };
  const allOk = Object.values(checks).every(Boolean);
  if (!allOk) {
    throw new Error(`Double-run verification FAILED for ${agentId} seed=${seed}: ${JSON.stringify(checks)}`);
  }

  const st = run1.state;
  const solved = isSolved(st);
  const endReason = solved ? 'cleared' : (st.dead ? 'death' : 'max_ticks');

  const replay = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: run1.actions,
    final_score: st.progressScore,
    frames_or_moves: st.tick,
    metric_label: 'progress_score (100*(max_floor-1)+max_coins)',
    higher_is_better: true,
    determinism_hash: run1.hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      solved,
      end_reason: endReason,
      target_level: TARGET_LEVEL,
      target_coins: TARGET_COINS,
      max_ticks: MAX_TICKS,
      final_level: st.level,
      max_level: st.maxLevel,
      final_hp: st.player.hp,
      final_atk: st.player.atk,
      final_coins: st.coins,
      max_coins: st.maxCoins,
      enemies_slain: st.totalEnemiesSlain,
      chests_opened: st.totalChestsOpened,
      potions_used: st.totalPotionsUsed,
      death_tick: st.deathTick,
      dungeon_name: st.dungeonName,
      trace_sha256: run1.traceDigest,
    },
  };

  return replay;
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const noopReplay = verifyAndBuildReplay(
    'baseline_noop',
    SEED_PRIMARY,
    makeBaselineNoopPolicy(),
    'No-op baseline standing still on Floor 1 until turn budget expires; verifies honest unsolved result.'
  );

  const explorerReplay = verifyAndBuildReplay(
    'scripted_fog_explorer',
    SEED_PRIMARY,
    makeScriptedFogExplorerPolicy(),
    'Lightweight fog-of-war-respecting BFS explorer/combat agent targeting chests, potions, stairs, and unvisited floor tiles.'
  );

  const divReplay = verifyAndBuildReplay(
    'scripted_fog_explorer',
    SEED_DIVERGENCE,
    makeScriptedFogExplorerPolicy(),
    'Seed 99 divergence verification run (not written as primary seed-42 submission).'
  );

  const diverged = divReplay.determinism_hash !== explorerReplay.determinism_hash
    && divReplay.extra.trace_sha256 !== explorerReplay.extra.trace_sha256;

  if (!diverged) {
    throw new Error('Seed divergence check FAILED: seed 42 and seed 99 produced identical hashes!');
  }

  const noopPath = path.join(RUNS_DIR, `${GAME_ID}_baseline_noop_seed${SEED_PRIMARY}.json`);
  const explorerPath = path.join(RUNS_DIR, `${GAME_ID}_scripted_fog_explorer_seed${SEED_PRIMARY}.json`);
  fs.writeFileSync(noopPath, JSON.stringify(noopReplay, null, 2) + '\n', 'utf8');
  fs.writeFileSync(explorerPath, JSON.stringify(explorerReplay, null, 2) + '\n', 'utf8');

  const summary = {
    game_id: GAME_ID,
    upstream_repo: 'https://github.com/ericmaddox/html-dungeon-crawl',
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    target: { level: TARGET_LEVEL, coins: TARGET_COINS, max_ticks: MAX_TICKS },
    seed_divergence: {
      seed_a: SEED_PRIMARY,
      seed_b: SEED_DIVERGENCE,
      hash_a: explorerReplay.determinism_hash,
      hash_b: divReplay.determinism_hash,
      diverged,
      seed_b_extra: divReplay.extra,
    },
    runs: [
      {
        agent_id: noopReplay.agent_id,
        file: path.relative(REPO_ROOT, noopPath),
        solved: noopReplay.extra.solved,
        end_reason: noopReplay.extra.end_reason,
        frames_or_moves: noopReplay.frames_or_moves,
        final_score: noopReplay.final_score,
        determinism_hash: noopReplay.determinism_hash,
        extra: noopReplay.extra,
      },
      {
        agent_id: explorerReplay.agent_id,
        file: path.relative(REPO_ROOT, explorerPath),
        solved: explorerReplay.extra.solved,
        end_reason: explorerReplay.extra.end_reason,
        frames_or_moves: explorerReplay.frames_or_moves,
        final_score: explorerReplay.final_score,
        determinism_hash: explorerReplay.determinism_hash,
        extra: explorerReplay.extra,
      },
    ],
  };

  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

main();
