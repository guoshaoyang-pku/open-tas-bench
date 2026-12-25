'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  createGauntletEnv,
  PINNED_SHA,
  TICK_RATE_HZ,
  DEFAULT_LEVEL_INDEX,
} = require('../ext_js_gauntlet/adapter');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions/runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');

const GAME_ID = 'ext_js_gauntlet_hard';
const LEVEL_ID = 'dungeon_one_full_clear_and_deeper';
const SEED = 42;
const LEVEL_INDEX = DEFAULT_LEVEL_INDEX; // Dungeon One (levels/level1.png)
const PLAYER_CLASS = 'WARRIOR';
const MAX_FRAMES = 18000; // 300s @ 60 Hz (exceeds Warrior 500 HP pure autohurt ceiling of 15,000 ticks)

function dirToToken(dx, dy) {
  let t = '';
  if (dy < 0) t += 'U';
  else if (dy > 0) t += 'D';
  if (dx < 0) t += 'L';
  else if (dx > 0) t += 'R';
  return t || 'N';
}

function hasLineOfSight(mapInfo, px, py, tx, ty) {
  const steps = Math.max(1, Math.ceil(Math.hypot(tx - px, ty - py) / 16));
  for (let i = 1; i < steps; i++) {
    const x = px + ((tx - px) * i) / steps + 16;
    const y = py + ((ty - py) * i) / steps + 16;
    if (mapInfo.isWall(Math.floor(x / 32), Math.floor(y / 32))) return false;
  }
  return true;
}

function aimTokenIfAligned(mapInfo, px, py, tx, ty, maxDistPx) {
  const dx = tx - px;
  const dy = ty - py;
  const dist = Math.hypot(dx, dy);
  if (dist > maxDistPx || dist < 1) return null;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  let tok = null;
  if (adx <= 20) tok = dy < 0 ? 'UF' : 'DF';
  else if (ady <= 20) tok = dx < 0 ? 'LF' : 'RF';
  else if (Math.abs(adx - ady) <= 24) tok = (dy < 0 ? 'U' : 'D') + (dx < 0 ? 'L' : 'R') + 'F';
  if (!tok) return null;
  if (!hasLineOfSight(mapInfo, px, py, tx, ty)) return null;
  return tok;
}

function bfsNextDir(mapInfo, startTx, startTy, goalSet, doorSet, hasKeys) {
  const { tw, th, isWall } = mapInfo;
  if (goalSet.size === 0) return null;
  const key = (tx, ty) => `${tx},${ty}`;
  const visited = new Set([key(startTx, startTy)]);
  const queue = [{ tx: startTx, ty: startTy, firstDx: 0, firstDy: 0 }];
  const dirs = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [1, -1], [-1, 1], [-1, -1],
  ];

  while (queue.length > 0) {
    const cur = queue.shift();
    for (const [dx, dy] of dirs) {
      const nx = cur.tx + dx;
      const ny = cur.ty + dy;
      if (nx < 0 || ny < 0 || nx >= tw || ny >= th) continue;
      const k = key(nx, ny);
      if (visited.has(k)) continue;
      if (isWall(nx, ny)) continue;
      if (dx !== 0 && dy !== 0 && (isWall(cur.tx + dx, cur.ty) || isWall(cur.tx, cur.ty + dy))) continue;
      if (doorSet.has(k) && !hasKeys && !goalSet.has(k)) continue;

      const fdx = cur.firstDx === 0 && cur.firstDy === 0 ? dx : cur.firstDx;
      const fdy = cur.firstDx === 0 && cur.firstDy === 0 ? dy : cur.firstDy;
      if (goalSet.has(k)) return { dx: fdx, dy: fdy };
      visited.add(k);
      queue.push({ tx: nx, ty: ny, firstDx: fdx, firstDy: fdy });
    }
  }
  return null;
}

function makeScriptedBfsCombatPolicy() {
  let lastX = null;
  let lastY = null;
  let stuckTicks = 0;

  return function chooseAction(env, state) {
    const mapInfo = env.getMapAndEntities();
    const px = state.x;
    const py = state.y;
    const ptx = Math.floor((px + 16) / 32);
    const pty = Math.floor((py + 16) / 32);

    if (lastX !== null && Math.hypot(px - lastX, py - lastY) < 0.25) {
      stuckTicks += 1;
    } else {
      stuckTicks = 0;
    }
    lastX = px;
    lastY = py;

    let closeMonsters = 0;
    let bestTarget = null;
    let bestTargetDist = Infinity;
    let bestAimToken = null;
    let bestAimDist = Infinity;

    const doorSet = new Set();
    const keyGoals = new Set();
    const healthGoals = new Set();
    const treasureGoals = new Set();
    const generatorGoals = new Set();
    const monsterGoals = new Set();
    const exitGoals = new Set();

    for (const e of mapInfo.entities) {
      const d = Math.hypot(e.x - px, e.y - py);
      const tx = Math.floor((e.x + 16) / 32);
      const ty = Math.floor((e.y + 16) / 32);
      const tk = `${tx},${ty}`;

      if (e.kind === 'door') {
        doorSet.add(tk);
      } else if (e.kind === 'exit') {
        exitGoals.add(tk);
      } else if (e.kind === 'treasure' && !e.isPoison) {
        treasureGoals.add(tk);
        if (e.isKey) keyGoals.add(tk);
        if (e.isHealth) healthGoals.add(tk);
      } else if (e.kind === 'generator') {
        generatorGoals.add(tk);
        const aim = aimTokenIfAligned(mapInfo, px, py, e.x, e.y, 260);
        if (aim && d < bestAimDist) {
          bestAimDist = d;
          bestAimToken = aim;
        }
      } else if (e.kind === 'monster') {
        monsterGoals.add(tk);
        if (d < 192) closeMonsters++;
        const aim = aimTokenIfAligned(mapInfo, px, py, e.x, e.y, 280);
        if (aim && d < bestAimDist) {
          bestAimDist = d;
          bestAimToken = aim;
        }
        if (d < bestTargetDist) {
          bestTargetDist = d;
          bestTarget = e;
        }
      }
    }

    const nukePrefix = state.potions > 0 && closeMonsters >= 3 ? 'P' : '';

    // Shoot aligned nearby monster/generator unless stuck or breaking stalemate
    if (bestAimToken && stuckTicks < 45 && state.frame % 14 !== 0) {
      return nukePrefix + bestAimToken;
    }

    const hasKeys = state.keys > 0;
    let stepDir = null;

    // Prioritize healing when low HP
    if (state.health < 250 && healthGoals.size > 0) {
      stepDir = bfsNextDir(mapInfo, ptx, pty, healthGoals, doorSet, hasKeys);
    }
    // If all generators destroyed on current floor, head to exit
    if (!stepDir && generatorGoals.size === 0 && exitGoals.size > 0) {
      stepDir = bfsNextDir(mapInfo, ptx, pty, exitGoals, doorSet, hasKeys);
    }
    // Prioritize reachable keys to unlock doors, then treasures, then generators, then monsters, then exit
    if (!stepDir && keyGoals.size > 0 && state.keys < 2) {
      stepDir = bfsNextDir(mapInfo, ptx, pty, keyGoals, doorSet, hasKeys);
    }
    if (!stepDir) {
      stepDir = bfsNextDir(mapInfo, ptx, pty, treasureGoals, doorSet, hasKeys);
    }
    if (!stepDir) {
      stepDir = bfsNextDir(mapInfo, ptx, pty, generatorGoals, doorSet, hasKeys);
    }
    if (!stepDir) {
      stepDir = bfsNextDir(mapInfo, ptx, pty, monsterGoals, doorSet, hasKeys);
    }
    if (!stepDir) {
      stepDir = bfsNextDir(mapInfo, ptx, pty, exitGoals, doorSet, hasKeys);
    }

    if (stepDir) {
      const tok = dirToToken(stepDir.dx, stepDir.dy);
      if (bestAimToken && state.frame % 3 === 0) {
        return nukePrefix + bestAimToken;
      }
      return nukePrefix + tok;
    }

    // Fallback when blocked by closed doors with no keys or unreachable targets
    if (bestTarget) {
      const dx = Math.sign(bestTarget.x - px);
      const dy = Math.sign(bestTarget.y - py);
      return nukePrefix + dirToToken(dx, dy) + (state.frame % 4 === 0 ? 'F' : '');
    }

    return nukePrefix || 'N';
  };
}

function createTracker(initialState) {
  const levelInitialGens = new Map([[initialState.level, initialState.generators]]);
  const levelMinGens = new Map([[initialState.level, initialState.generators]]);
  let maxLevelReached = initialState.level;
  let levelsCleared = 0;
  let prevLevel = initialState.level;
  let dungeonOneExited = false;
  let deathTick = initialState.dead ? initialState.frame : null;
  let peakScore = initialState.score;
  let maxHealthSeen = initialState.health;

  function observe(state) {
    if (state.level !== prevLevel) {
      if (state.level > prevLevel) {
        levelsCleared += 1;
        if (prevLevel === LEVEL_INDEX) {
          dungeonOneExited = true;
        }
      }
      prevLevel = state.level;
      if (!levelInitialGens.has(state.level)) {
        levelInitialGens.set(state.level, state.generators);
        levelMinGens.set(state.level, state.generators);
      }
    }
    if (state.level > maxLevelReached) maxLevelReached = state.level;
    const prevMin = levelMinGens.has(state.level) ? levelMinGens.get(state.level) : state.generators;
    if (state.generators < prevMin) {
      levelMinGens.set(state.level, state.generators);
    }
    if (state.dead && deathTick === null) deathTick = state.frame;
    if (state.score > peakScore) peakScore = state.score;
    if (state.health > maxHealthSeen) maxHealthSeen = state.health;
  }

  function finalize(finalState) {
    const initialD1 = levelInitialGens.get(LEVEL_INDEX) || 0;
    const minD1 = levelMinGens.has(LEVEL_INDEX) ? levelMinGens.get(LEVEL_INDEX) : initialD1;
    const destroyedD1 = Math.max(0, initialD1 - minD1);
    let totalDestroyed = 0;
    for (const [lvl, initCount] of levelInitialGens.entries()) {
      const minCount = levelMinGens.has(lvl) ? levelMinGens.get(lvl) : initCount;
      totalDestroyed += Math.max(0, initCount - minCount);
    }
    const d1AllGeneratorsDestroyed = initialD1 > 0 && destroyedD1 >= initialD1;
    const fullClear = Boolean(finalState.won) || (dungeonOneExited && d1AllGeneratorsDestroyed);

    let endReason = 'horizon_budget';
    if (fullClear) endReason = 'full_clear';
    else if (finalState.dead) endReason = 'death';
    else if (finalState.fsm !== 'playing') endReason = `fsm_${finalState.fsm}`;

    return {
      solved: fullClear,
      end_reason: endReason,
      death_tick: deathTick,
      max_level_reached: maxLevelReached,
      levels_cleared: levelsCleared,
      dungeon_one_initial_generators: initialD1,
      dungeon_one_generators_destroyed: destroyedD1,
      dungeon_one_all_generators_destroyed: d1AllGeneratorsDestroyed,
      dungeon_one_exited: dungeonOneExited,
      total_generators_destroyed: totalDestroyed,
      peak_score: peakScore,
      max_health_seen: maxHealthSeen,
    };
  }

  return { observe, finalize };
}

function recordRun(policyFactory) {
  const env = createGauntletEnv({
    seed: SEED,
    levelIndex: LEVEL_INDEX,
    playerClass: PLAYER_CLASS,
  });
  const policyFn = policyFactory();
  const actions = [];
  let state = env.getState();
  const tracker = createTracker(state);

  while (state.frame < MAX_FRAMES && !state.dead && !state.won && state.fsm === 'playing') {
    const act = policyFn(env, state);
    actions.push(act);
    state = env.step(act);
    tracker.observe(state);
  }
  const hash = env.hashSnapshot();
  const metrics = tracker.finalize(state);
  return { actions, state, hash, metrics };
}

function verifyReplay(actions) {
  const env = createGauntletEnv({
    seed: SEED,
    levelIndex: LEVEL_INDEX,
    playerClass: PLAYER_CLASS,
  });
  let state = env.getState();
  const tracker = createTracker(state);
  for (let i = 0; i < actions.length; i++) {
    state = env.step(actions[i]);
    tracker.observe(state);
  }
  const hash = env.hashSnapshot();
  const metrics = tracker.finalize(state);
  return { state, hash, metrics };
}

function runAndWrite({ agentId, agentTier, filename, policyFactory, notes }) {
  const t0 = Date.now();
  const r1 = recordRun(policyFactory);
  const r2 = verifyReplay(r1.actions);
  const elapsedSec = Math.round(((Date.now() - t0) / 1000) * 10000) / 10000;

  if (
    r1.hash !== r2.hash ||
    r1.state.score !== r2.state.score ||
    r1.state.frame !== r2.state.frame ||
    r1.state.health !== r2.state.health ||
    r1.metrics.death_tick !== r2.metrics.death_tick
  ) {
    throw new Error(
      `Determinism check FAILED for ${agentId}: ` +
      `hash1=${r1.hash} hash2=${r2.hash}, score1=${r1.state.score} score2=${r2.state.score}, ` +
      `frame1=${r1.state.frame} frame2=${r2.state.frame}`
    );
  }

  const actionsHash = 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(r1.actions)).digest('hex');
  const payload = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    actions: r1.actions,
    final_score: r1.state.score,
    frames_or_moves: r1.state.frame,
    metric_label: 'score',
    higher_is_better: true,
    determinism_hash: r1.hash,
    agent_id: agentId,
    verified_at: new Date().toISOString().slice(0, 19) + 'Z',
    verified_double_run: true,
    notes,
    extra: {
      solved: r1.metrics.solved,
      end_reason: r1.metrics.end_reason,
      death_tick: r1.metrics.death_tick,
      player_class: PLAYER_CLASS,
      start_level_index: LEVEL_INDEX,
      final_level_index: r1.state.level,
      final_level_name: r1.state.levelName,
      max_level_reached: r1.metrics.max_level_reached,
      levels_cleared: r1.metrics.levels_cleared,
      dungeon_one_initial_generators: r1.metrics.dungeon_one_initial_generators,
      dungeon_one_generators_destroyed: r1.metrics.dungeon_one_generators_destroyed,
      dungeon_one_all_generators_destroyed: r1.metrics.dungeon_one_all_generators_destroyed,
      dungeon_one_exited: r1.metrics.dungeon_one_exited,
      total_generators_destroyed: r1.metrics.total_generators_destroyed,
      final_health: r1.state.health,
      dead: r1.state.dead,
      won: r1.state.won,
      remaining_monsters: r1.state.monsters,
      remaining_generators: r1.state.generators,
      remaining_treasures: r1.state.treasures,
      keys_held: r1.state.keys,
      potions_held: r1.state.potions,
      max_frames_budget: MAX_FRAMES,
      actions_sha256: actionsHash,
      rng_type: 'LCG_1664525_1013904223',
      upstream_repo: 'https://github.com/jakesgordon/javascript-gauntlet',
      reused_adapter: 'harness/adapters/ext_js_gauntlet/adapter.js',
      assets_redistributed: false,
    },
  };

  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const outPath = path.join(RUNS_DIR, filename);
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');

  console.log(
    `[OK] ${agentId}: solved=${r1.metrics.solved}, end=${r1.metrics.end_reason}, score=${r1.state.score}, ` +
    `frames=${r1.state.frame}, hp=${r1.state.health}, death_tick=${r1.metrics.death_tick}, ` +
    `d1_gen_destroyed=${r1.metrics.dungeon_one_generators_destroyed}/${r1.metrics.dungeon_one_initial_generators}, ` +
    `max_level=${r1.metrics.max_level_reached}, hash=${r1.hash}, elapsed=${elapsedSec}s`
  );

  return {
    summaryEntry: {
      name: agentId,
      agent_id: agentId,
      agent_tier: agentTier,
      replay_file: `submissions/runs/${filename}`,
      solved: r1.metrics.solved,
      end_reason: r1.metrics.end_reason,
      death_tick: r1.metrics.death_tick,
      frames_or_moves: r1.state.frame,
      final_score: r1.state.score,
      final_health: r1.state.health,
      dead: r1.state.dead,
      won: r1.state.won,
      final_level_index: r1.state.level,
      final_level_name: r1.state.levelName,
      max_level_reached: r1.metrics.max_level_reached,
      levels_cleared: r1.metrics.levels_cleared,
      dungeon_one_initial_generators: r1.metrics.dungeon_one_initial_generators,
      dungeon_one_generators_destroyed: r1.metrics.dungeon_one_generators_destroyed,
      dungeon_one_all_generators_destroyed: r1.metrics.dungeon_one_all_generators_destroyed,
      dungeon_one_exited: r1.metrics.dungeon_one_exited,
      total_generators_destroyed: r1.metrics.total_generators_destroyed,
      remaining_monsters: r1.state.monsters,
      remaining_generators: r1.state.generators,
      remaining_treasures: r1.state.treasures,
      keys_held: r1.state.keys,
      potions_held: r1.state.potions,
      actions_sha256: actionsHash,
      determinism_hash: r1.hash,
      verified_double_run: true,
      elapsed_sec: elapsedSec,
    },
    payload,
  };
}

function main() {
  const base = runAndWrite({
    agentId: 'baseline_noop',
    agentTier: 'baseline',
    filename: 'ext_js_gauntlet_hard_baseline_noop_seed42.json',
    policyFactory: () => () => 'N',
    notes: 'No-op baseline sending N every 60Hz tick on Dungeon One full-clear hard benchmark (horizon 18,000 ticks, Warrior, seed=42).',
  });

  const scripted = runAndWrite({
    agentId: 'scripted_bfs_combat',
    agentTier: 'scripted',
    filename: 'ext_js_gauntlet_hard_scripted_bfs_combat_seed42.json',
    policyFactory: makeScriptedBfsCombatPolicy,
    notes: 'Lightweight scripted BFS + 8-way LOS combat + key/health/treasure/exit agent on Dungeon One full-clear hard benchmark (horizon 18,000 ticks, Warrior, seed=42).',
  });

  const summary = {
    game_id: GAME_ID,
    upstream_repo: 'https://github.com/jakesgordon/javascript-gauntlet',
    commit_sha: PINNED_SHA,
    upstream_license: 'MIT',
    reused_adapter: 'harness/adapters/ext_js_gauntlet/adapter.js (read-only)',
    level_id: LEVEL_ID,
    start_level_index: LEVEL_INDEX,
    start_level_name: 'Dungeon One',
    player_class: PLAYER_CLASS,
    win_condition: {
      description: 'Strict full-clear: destroy ALL 5 Dungeon One generators AND reach the exit to descend to Dungeon Two+ while alive (or win Dungeon Ten).',
      dungeon_one_generators_required: 5,
      exit_required: true,
      max_ticks_budget: MAX_FRAMES,
      autohurt_note: 'Warrior starts at 500 HP and loses 1 HP every 30 ticks (0.5s), capping idle survival at 15,000 ticks without health pickups.',
    },
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    generated_at: new Date().toISOString(),
    runs: [base.summaryEntry, scripted.summaryEntry],
  };

  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(`[OK] Wrote summary -> ${SUMMARY_PATH}`);
}

if (require.main === module) {
  main();
}
