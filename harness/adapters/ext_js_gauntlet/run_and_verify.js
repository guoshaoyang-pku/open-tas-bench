'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  createGauntletEnv,
  PINNED_SHA,
  TICK_RATE_HZ,
  DEFAULT_LEVEL_INDEX,
  DEFAULT_PLAYER_CLASS,
} = require('./adapter');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions/runs');
const SEED = 42;
const LEVEL_INDEX = DEFAULT_LEVEL_INDEX; // Dungeon One (levels/level1.png)
const PLAYER_CLASS = 'WARRIOR';
const MAX_FRAMES = 3600; // 60 seconds @ 60 Hz

function dirToToken(dx, dy) {
  let t = '';
  if (dy < 0) t += 'U';
  else if (dy > 0) t += 'D';
  if (dx < 0) t += 'L';
  else if (dx > 0) t += 'R';
  return t || 'N';
}

// Compute 8-way aim token if target is aligned within tolerance, else null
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

// BFS on tile grid from player tile to nearest goal tile
function bfsNextDir(mapInfo, startTx, startTy, goalSet, doorSet, hasKeys) {
  const { tw, th, isWall } = mapInfo;
  const key = (tx, ty) => `${tx},${ty}`;
  if (goalSet.size === 0) return null;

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
      // Avoid diagonal corner clipping through walls
      if (dx !== 0 && dy !== 0 && (isWall(cur.tx + dx, cur.ty) || isWall(cur.tx, cur.ty + dy))) continue;
      if (doorSet.has(k) && !hasKeys && !goalSet.has(k)) continue;

      const fdx = cur.firstDx === 0 && cur.firstDy === 0 ? dx : cur.firstDx;
      const fdy = cur.firstDx === 0 && cur.firstDy === 0 ? dy : cur.firstDy;
      if (goalSet.has(k)) {
        return { dx: fdx, dy: fdy };
      }
      visited.add(k);
      queue.push({ tx: nx, ty: ny, firstDx: fdx, firstDy: fdy });
    }
  }
  return null;
}

function chooseScriptedAction(env, state) {
  const mapInfo = env.getMapAndEntities();
  const px = state.x;
  const py = state.y;
  const ptx = Math.floor((px + 16) / 32);
  const pty = Math.floor((py + 16) / 32);

  let closeMonsters = 0;
  let bestTarget = null;
  let bestTargetDist = Infinity;
  let bestAimToken = null;
  let bestAimDist = Infinity;

  const doorSet = new Set();
  const treasureGoals = new Set();
  const generatorGoals = new Set();
  const monsterGoals = new Set();

  for (const e of mapInfo.entities) {
    const d = Math.hypot(e.x - px, e.y - py);
    const tx = Math.floor((e.x + 16) / 32);
    const ty = Math.floor((e.y + 16) / 32);
    const tk = `${tx},${ty}`;

    if (e.kind === 'door') {
      doorSet.add(tk);
    } else if (e.kind === 'treasure' && !e.isPoison) {
      treasureGoals.add(tk);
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

  // Use potion nuke if holding one and surrounded
  const nukePrefix = state.potions > 0 && closeMonsters >= 3 ? 'P' : '';

  // Priority 1: shoot aligned nearby monster or generator (periodic move breaks stalemate)
  if (bestAimToken && (state.frame % 16 !== 0)) {
    return nukePrefix + bestAimToken;
  }

  // Priority 2: BFS toward nearest non-poison treasure
  let stepDir = bfsNextDir(mapInfo, ptx, pty, treasureGoals, doorSet, state.keys > 0);
  if (!stepDir) {
    // Priority 3: BFS toward nearest generator
    stepDir = bfsNextDir(mapInfo, ptx, pty, generatorGoals, doorSet, state.keys > 0);
  }
  if (!stepDir) {
    // Priority 4: BFS toward nearest monster
    stepDir = bfsNextDir(mapInfo, ptx, pty, monsterGoals, doorSet, state.keys > 0);
  }

  if (stepDir) {
    const tok = dirToToken(stepDir.dx, stepDir.dy);
    // Fire occasionally while aligned with target
    if (bestAimToken && state.frame % 3 === 0) {
      return nukePrefix + bestAimToken;
    }
    return nukePrefix + tok;
  }

  if (bestTarget) {
    const dx = Math.sign(bestTarget.x - px);
    const dy = Math.sign(bestTarget.y - py);
    return nukePrefix + dirToToken(dx, dy) + (state.frame % 4 === 0 ? 'F' : '');
  }

  return nukePrefix || 'N';
}

function recordRun(agentId, policyFn) {
  const env = createGauntletEnv({
    seed: SEED,
    levelIndex: LEVEL_INDEX,
    playerClass: PLAYER_CLASS,
  });
  const actions = [];
  let state = env.getState();
  while (state.frame < MAX_FRAMES && !state.dead && !state.won && state.fsm === 'playing') {
    const act = policyFn(env, state);
    actions.push(act);
    state = env.step(act);
  }
  const hash = env.hashSnapshot();
  return { actions, state, hash };
}

function verifyReplay(actions) {
  const env = createGauntletEnv({
    seed: SEED,
    levelIndex: LEVEL_INDEX,
    playerClass: PLAYER_CLASS,
  });
  let state = env.getState();
  for (let i = 0; i < actions.length; i++) {
    state = env.step(actions[i]);
  }
  const hash = env.hashSnapshot();
  return { state, hash };
}

function runAndWrite({ agentId, filename, policyFn, notes }) {
  const r1 = recordRun(agentId, policyFn);
  const r2 = verifyReplay(r1.actions);

  const hashMatch = r1.hash === r2.hash;
  const scoreMatch = r1.state.score === r2.state.score;
  const frameMatch = r1.state.frame === r2.state.frame;
  if (!hashMatch || !scoreMatch || !frameMatch) {
    throw new Error(
      `Determinism check FAILED for ${agentId}: ` +
      `hash1=${r1.hash} hash2=${r2.hash}, score1=${r1.state.score} score2=${r2.state.score}, frame1=${r1.state.frame} frame2=${r2.state.frame}`
    );
  }

  const actionsHash = 'sha256:' + crypto.createHash('sha256').update(JSON.stringify(r1.actions)).digest('hex');
  const payload = {
    schema_version: '1.0',
    game_id: 'ext_js_gauntlet',
    commit_sha: PINNED_SHA,
    level_id: `level${LEVEL_INDEX - 7}_dungeon_one`,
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
      player_class: PLAYER_CLASS,
      level_index: LEVEL_INDEX,
      level_name: r1.state.levelName,
      final_health: r1.state.health,
      dead: r1.state.dead,
      won: r1.state.won,
      remaining_monsters: r1.state.monsters,
      remaining_generators: r1.state.generators,
      remaining_treasures: r1.state.treasures,
      keys_held: r1.state.keys,
      potions_held: r1.state.potions,
      actions_sha256: actionsHash,
      rng_type: 'LCG_1664525_1013904223',
      upstream_repo: 'https://github.com/jakesgordon/javascript-gauntlet',
      assets_redistributed: false,
    },
  };

  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const outPath = path.join(RUNS_DIR, filename);
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(
    `[OK] ${agentId}: score=${r1.state.score}, frames=${r1.state.frame}, health=${r1.state.health}, ` +
    `dead=${r1.state.dead}, generators=${r1.state.generators}, treasures=${r1.state.treasures}, ` +
    `hash=${r1.hash} -> ${outPath}`
  );
  return payload;
}

function main() {
  const base = runAndWrite({
    agentId: 'baseline_noop',
    filename: 'ext_js_gauntlet_baseline_noop_seed42.json',
    policyFn: () => 'N',
    notes: 'No-op baseline sending N every 60Hz tick on Dungeon One (level index 8, Warrior, seed=42).',
  });

  const scripted = runAndWrite({
    agentId: 'scripted_combat_collect',
    filename: 'ext_js_gauntlet_scripted_combat_collect_seed42.json',
    policyFn: chooseScriptedAction,
    notes: 'Deterministic BFS-explore + 8-way aim/shoot + potion-nuke scripted agent on Dungeon One (level index 8, Warrior, seed=42).',
  });

  console.log(
    `SUMMARY: baseline score=${base.final_score} (frames=${base.frames_or_moves}, hp=${base.extra.final_health}) | ` +
    `scripted score=${scripted.final_score} (frames=${scripted.frames_or_moves}, hp=${scripted.extra.final_health})`
  );
  if (scripted.final_score <= base.final_score) {
    console.warn('WARNING: scripted agent did not outscore baseline!');
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}
