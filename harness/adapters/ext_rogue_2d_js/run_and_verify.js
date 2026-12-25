'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Rogue2DAdapter, COMMIT_SHA } = require('./adapter');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');

const GAME_ID = 'ext_rogue_2d_js';
const LEVEL_ID = 'full_clear_all10_hp100_120t';
const MAX_TICKS = 120;
const TARGET_HP = 100;
const TICK_RATE_HZ = 1;

const DIRS = [
  { act: 'R', dx: 1, dy: 0 },
  { act: 'L', dx: -1, dy: 0 },
  { act: 'D', dx: 0, dy: 1 },
  { act: 'U', dx: 0, dy: -1 },
];

function bfsFirstStep(grid, startX, startY, isGoal) {
  const rows = grid.length;
  const cols = grid[0].length;
  const queue = [{ x: startX, y: startY, firstAct: null }];
  const visited = new Uint8Array(rows * cols);
  visited[startY * cols + startX] = 1;

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    for (const d of DIRS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const idx = ny * cols + nx;
      if (visited[idx]) continue;
      const tile = grid[ny][nx];
      const stepAct = cur.firstAct || d.act;
      if (isGoal(nx, ny, tile)) {
        return stepAct;
      }
      if (tile === '-' || tile === 'HP' || tile === 'SW') {
        visited[idx] = 1;
        queue.push({ x: nx, y: ny, firstAct: stepAct });
      }
    }
  }
  return null;
}

function chooseExplorerCombatAction(state) {
  const { x, y, hp } = state.player;
  const grid = state.grid;

  // Attack if any enemy is 4-adjacent
  for (const d of DIRS) {
    const nx = x + d.dx;
    const ny = y + d.dy;
    if (ny >= 0 && ny < grid.length && nx >= 0 && nx < grid[0].length) {
      if (grid[ny][nx] === 'E') {
        return 'A';
      }
    }
  }

  // Grab potion when damaged
  if (hp <= 70) {
    const potStep = bfsFirstStep(grid, x, y, (_nx, _ny, t) => t === 'HP');
    if (potStep) return potStep;
  }

  // Prioritize sword pickup for ATK boost
  const swordStep = bfsFirstStep(grid, x, y, (_nx, _ny, t) => t === 'SW');
  if (swordStep) return swordStep;

  // Navigate toward nearest enemy
  const enemyStep = bfsFirstStep(grid, x, y, (_nx, _ny, t) => t === 'E');
  if (enemyStep) return enemyStep;

  // Fallback: any walkable tile
  for (const d of DIRS) {
    const nx = x + d.dx;
    const ny = y + d.dy;
    if (ny >= 0 && ny < grid.length && nx >= 0 && nx < grid[0].length) {
      const t = grid[ny][nx];
      if (t === '-' || t === 'HP' || t === 'SW') {
        return d.act;
      }
    }
  }
  return 'N';
}

function chooseNoopAction() {
  return 'N';
}

function sha256Of(obj) {
  return 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

function runAgent(seed, agentFn) {
  const adapter = new Rogue2DAdapter({ seed, maxTicks: MAX_TICKS, targetHp: TARGET_HP });
  let state = adapter.getState();
  while (!state.dead && state.enemiesRemaining > 0 && state.tick < MAX_TICKS) {
    const act = agentFn(state);
    state = adapter.step(act);
  }
  return {
    actions: adapter.actions.slice(),
    state,
    determinismHash: adapter.getDeterminismHash(),
    traceSha256: adapter.getTraceSha256(),
    actionsSha256: sha256Of(adapter.actions),
    initialEnemies: adapter.initialEnemies,
    remainingPotions: adapter.countRemainingTile('HP'),
    remainingSwords: adapter.countRemainingTile('SW'),
  };
}

function replayActions(seed, actions) {
  const adapter = new Rogue2DAdapter({ seed, maxTicks: MAX_TICKS, targetHp: TARGET_HP });
  let state = adapter.getState();
  for (const act of actions) {
    if (state.dead || state.enemiesRemaining === 0 || state.tick >= MAX_TICKS) break;
    state = adapter.step(act);
  }
  return {
    state,
    determinismHash: adapter.getDeterminismHash(),
    traceSha256: adapter.getTraceSha256(),
    actionsSha256: sha256Of(adapter.actions),
    remainingPotions: adapter.countRemainingTile('HP'),
    remainingSwords: adapter.countRemainingTile('SW'),
  };
}

function verifyAndBuildReplay(agentId, seed, agentFn, outFile) {
  const rec = runAgent(seed, agentFn);
  const rep = replayActions(seed, rec.actions);

  const checks = [
    ['determinism_hash', rec.determinismHash, rep.determinismHash],
    ['trace_sha256', rec.traceSha256, rep.traceSha256],
    ['actions_sha256', rec.actionsSha256, rep.actionsSha256],
    ['tick', rec.state.tick, rep.state.tick],
    ['score', rec.state.score, rep.state.score],
    ['hp', rec.state.player.hp, rep.state.player.hp],
    ['enemies_slain', rec.state.enemiesSlain, rep.state.enemiesSlain],
    ['dead', rec.state.dead, rep.state.dead],
    ['death_tick', rec.state.deathTick, rep.state.deathTick],
    ['solved', rec.state.solved, rep.state.solved],
  ];
  for (const [k, a, b] of checks) {
    if (a !== b) {
      throw new Error(`Double-run mismatch for ${agentId} seed=${seed} field=${k}: ${a} !== ${b}`);
    }
  }

  const s = rec.state;
  const replay = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: rec.actions,
    final_score: s.score,
    frames_or_moves: s.tick,
    metric_label: 'dungeon_score (enemies_slain*100 + swords*50 + potions*10 + alive_hp)',
    higher_is_better: true,
    determinism_hash: rec.determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `Strict target: clear all 10 enemies, end alive with HP >= ${TARGET_HP}, within ${MAX_TICKS} turns. End reason: ${s.endReason}.`,
    extra: {
      solved: s.solved,
      end_reason: s.endReason,
      floor: s.floor,
      hp: s.player.hp,
      max_hp: s.player.maxHp,
      atk: s.player.atk,
      dead: s.dead,
      death_tick: s.deathTick,
      enemies_initial: rec.initialEnemies,
      enemies_slain: s.enemiesSlain,
      enemies_remaining: s.enemiesRemaining,
      swords_picked: s.swordsPicked,
      potions_picked: s.potionsPicked,
      remaining_potions: rec.remainingPotions,
      remaining_swords: rec.remainingSwords,
      target_hp: TARGET_HP,
      max_ticks_budget: MAX_TICKS,
      actions_sha256: rec.actionsSha256,
      trace_sha256: rec.traceSha256,
    },
  };

  fs.mkdirSync(RUNS_DIR, { recursive: true });
  fs.writeFileSync(path.join(RUNS_DIR, outFile), JSON.stringify(replay, null, 2) + '\n', 'utf8');
  return replay;
}

function main() {
  const rNoop42 = verifyAndBuildReplay(
    'baseline_noop',
    42,
    chooseNoopAction,
    'ext_rogue_2d_js_baseline_noop_seed42.json'
  );
  const rExp42 = verifyAndBuildReplay(
    'scripted_explorer_combat',
    42,
    chooseExplorerCombatAction,
    'ext_rogue_2d_js_scripted_explorer_combat_seed42.json'
  );
  const rExp99 = verifyAndBuildReplay(
    'scripted_explorer_combat',
    99,
    chooseExplorerCombatAction,
    'ext_rogue_2d_js_scripted_explorer_combat_seed99.json'
  );

  const diverged = rExp42.determinism_hash !== rExp99.determinism_hash;
  if (!diverged) {
    throw new Error('Seed divergence check failed: seed=42 and seed=99 produced identical hash');
  }

  const summary = {
    game_id: GAME_ID,
    upstream_repo: 'https://github.com/Wladyslaw13/rogue-2d-game',
    commit_sha: COMMIT_SHA,
    upstream_license: 'MIT',
    level_id: LEVEL_ID,
    rng_prng: 'seeded_lcg_32bit (1664525*s + 1013904223 mod 2^32)',
    target: {
      description: 'Clear all 10 enemies, end alive with HP >= 100, within 120 turns.',
      enemies_required: 10,
      min_final_hp: TARGET_HP,
      max_ticks_budget: MAX_TICKS,
    },
    seed_divergence_verified: diverged,
    generated_at: new Date().toISOString(),
    runs: [rNoop42, rExp42, rExp99].map((r) => ({
      agent_id: r.agent_id,
      rng_seed: r.rng_seed,
      replay_file: `submissions/runs/ext_rogue_2d_js_${r.agent_id}_seed${r.rng_seed}.json`,
      solved: r.extra.solved,
      end_reason: r.extra.end_reason,
      frames_or_moves: r.frames_or_moves,
      final_score: r.final_score,
      floor: r.extra.floor,
      hp: r.extra.hp,
      atk: r.extra.atk,
      dead: r.extra.dead,
      death_tick: r.extra.death_tick,
      enemies_slain: r.extra.enemies_slain,
      enemies_remaining: r.extra.enemies_remaining,
      swords_picked: r.extra.swords_picked,
      potions_picked: r.extra.potions_picked,
      determinism_hash: r.determinism_hash,
      verified_double_run: r.verified_double_run,
    })),
  };

  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

main();
