'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createUnderrunEnv, PINNED_SHA, TICK_RATE_HZ } = require('./adapter');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const OUT_DIR = path.join(REPO_ROOT, 'submissions', 'runs');

function bfsPath(grid, startTx, startTz, goalTx, goalTz) {
  const { w, h, data } = grid;
  const key = (x, z) => z * w + x;
  const isWalkable = (x, z) => x >= 0 && x < w && z >= 0 && z < h && data[key(x, z)] > 0 && data[key(x, z)] <= 7;

  const q = [[startTx, startTz]];
  const prev = new Map();
  const seen = new Set([key(startTx, startTz)]);
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  let found = null;
  while (q.length > 0) {
    const [cx, cz] = q.shift();
    if (Math.abs(cx - goalTx) <= 1 && Math.abs(cz - goalTz) <= 1 && (cx !== goalTx || cz !== goalTz)) {
      found = [cx, cz];
      break;
    }
    for (const [dx, dz] of dirs) {
      const nx = cx + dx;
      const nz = cz + dz;
      const nk = key(nx, nz);
      if (!seen.has(nk) && isWalkable(nx, nz)) {
        seen.add(nk);
        prev.set(nk, [cx, cz]);
        q.push([nx, nz]);
      }
    }
  }
  if (!found) return null;

  const route = [];
  let cur = found;
  while (cur && (cur[0] !== startTx || cur[1] !== startTz)) {
    route.push(cur);
    cur = prev.get(key(cur[0], cur[1]));
  }
  route.reverse();
  return route;
}

function chooseAimAction(state, enemies) {
  if (!state.player || enemies.length === 0) return { shoot: false, mx: 160, my: 90 };
  const px = state.player.x;
  const pz = state.player.z;
  let best = null;
  let bestDist = Infinity;
  for (const e of enemies) {
    const d = Math.hypot(e.x - px, e.z - pz);
    if (d < bestDist) {
      bestDist = d;
      best = e;
    }
  }
  if (!best || bestDist > 96) return { shoot: false, mx: 160, my: 90 };
  // Invert entity-player.js mouse angle calculation:
  // angle = atan2(mouse_y - (-34 + c.height * 0.8), mouse_x - (t.x + 6 + camera_x + c.width * 0.5))
  const originX = state.player.x + 6 + state.camera_x + 320 * 0.5;
  const originY = -34 + 180 * 0.8;
  const angle = Math.atan2(best.z - pz, best.x - px);
  const mx = Math.round(originX + Math.cos(angle) * 60);
  const my = Math.round(originY + Math.sin(angle) * 60);
  return { shoot: true, mx, my };
}

function runBaselineNoop({ seed = 42, levelId = 1, maxFrames = 600 } = {}) {
  const env = createUnderrunEnv({ seed, levelId });
  const actions = [];
  for (let i = 0; i < maxFrames; i++) {
    actions.push('N');
    env.step('N');
  }
  return {
    actions,
    state: env.getState(),
    hash: env.getCanonicalHash(),
    mathRandomCalls: env.getMathRandomCalls(),
  };
}

function runBfsSolver({ seed = 42, levelId = 1, maxFrames = 3600 } = {}) {
  const env = createUnderrunEnv({ seed, levelId });
  const grid = env.getLevelGrid();
  const actions = [];
  let cachedRoute = null;
  let targetCpuKey = null;

  for (let f = 0; f < maxFrames; f++) {
    const state = env.getState();
    if (!state.player || state.player.dead) break;
    if (state.cpus_total > 0 && state.cpus_rebooted >= state.cpus_total) break;

    const offlineCpus = state.cpus.filter((c) => c.h === 5);
    if (offlineCpus.length === 0) break;

    // Pick nearest offline CPU
    offlineCpus.sort((a, b) =>
      Math.hypot(a.x - state.player.x, a.z - state.player.z) -
      Math.hypot(b.x - state.player.x, b.z - state.player.z)
    );
    const goal = offlineCpus[0];
    const gKey = `${goal.x},${goal.z}`;
    const pTx = Math.floor((state.player.x + 3) / 8);
    const pTz = Math.floor((state.player.z + 2) / 8);
    const gTx = Math.floor(goal.x / 8);
    const gTz = Math.floor(goal.z / 8);

    if (targetCpuKey !== gKey || !cachedRoute || cachedRoute.length === 0 || (f % 30 === 0)) {
      cachedRoute = bfsPath(grid, pTx, pTz, gTx, gTz);
      targetCpuKey = gKey;
    }

    let moveChars = '';
    if (cachedRoute && cachedRoute.length > 0) {
      while (cachedRoute.length > 1) {
        const [wx, wz] = cachedRoute[0];
        const distW = Math.hypot((wx * 8 + 1) - state.player.x, (wz * 8 + 1) - state.player.z);
        if (distW < 4) cachedRoute.shift();
        else break;
      }
      const [nx, nz] = cachedRoute[0];
      const tx = nx * 8 + 1;
      const tz = nz * 8 + 1;
      if (state.player.x < tx - 1.5) moveChars += 'R';
      else if (state.player.x > tx + 1.5) moveChars += 'L';
      if (state.player.z < tz - 1.5) moveChars += 'D';
      else if (state.player.z > tz + 1.5) moveChars += 'U';
    } else {
      // Fallback: steer directly toward CPU collision box
      if (state.player.x < goal.x) moveChars += 'R';
      else if (state.player.x > goal.x + 6) moveChars += 'L';
      if (state.player.z < goal.z) moveChars += 'D';
      else if (state.player.z > goal.z + 6) moveChars += 'U';
    }

    // If very close to an offline CPU, nudge directly into its 9x9 collision box
    if (Math.hypot(goal.x - state.player.x, goal.z - state.player.z) < 20) {
      moveChars = '';
      if (state.player.x < goal.x) moveChars += 'R';
      else if (state.player.x > goal.x) moveChars += 'L';
      if (state.player.z < goal.z) moveChars += 'D';
      else if (state.player.z > goal.z) moveChars += 'U';
    }

    const aim = chooseAimAction(state, env.getEnemies());
    const action = (moveChars || (aim.shoot ? '' : 'N')) + (aim.shoot ? `F@${aim.mx},${aim.my}` : '');
    actions.push(action);
    env.step(action);
  }

  return {
    actions,
    state: env.getState(),
    hash: env.getCanonicalHash(),
    mathRandomCalls: env.getMathRandomCalls(),
  };
}

function replayActions(actions, { seed = 42, levelId = 1 } = {}) {
  const env = createUnderrunEnv({ seed, levelId });
  for (const act of actions) {
    env.step(act);
  }
  return {
    state: env.getState(),
    hash: env.getCanonicalHash(),
    mathRandomCalls: env.getMathRandomCalls(),
  };
}

function main() {
  const initProbe = createUnderrunEnv({ seed: 42, levelId: 1 });
  const initState = initProbe.getState();
  console.log('=== INIT PROBE (l1, seed=42) ===');
  console.log(JSON.stringify({
    commitSha: initProbe.commitSha,
    level: initState.current_level,
    cpus_total: initState.cpus_total,
    entity_count: initState.entity_count,
    spiders_alive: initState.spiders_alive,
    sentries_alive: initState.sentries_alive,
    level_num_verts: initState.level_num_verts,
    player: initState.player,
  }, null, 2));

  const verifiedAt = new Date().toISOString();
  const configs = [
    {
      agentId: 'baseline_noop',
      filename: 'ext_underrun_l1_baseline_noop_seed42.json',
      run: () => runBaselineNoop({ seed: 42, levelId: 1, maxFrames: 600 }),
      notes: 'No-op baseline on phoboslab/underrun level 1 (l1.png) at 60 Hz for 600 frames.',
    },
    {
      agentId: 'bfs_cpu_reboot_solver',
      filename: 'ext_underrun_l1_bfs_cpu_reboot_solver_seed42.json',
      run: () => runBfsSolver({ seed: 42, levelId: 1, maxFrames: 3600 }),
      notes: 'BFS pathfinder + nearest-enemy plasma shooter on phoboslab/underrun level 1 (l1.png) at 60 Hz.',
    },
  ];

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const summary = [];

  for (const cfg of configs) {
    const r1 = cfg.run();
    const r2 = replayActions(r1.actions, { seed: 42, levelId: 1 });
    const match = r1.hash === r2.hash;
    const altSeed = replayActions(r1.actions, { seed: 99, levelId: 1 });

    console.log(`\n=== ${cfg.agentId} ===`);
    console.log({
      frames: r1.actions.length,
      cpus_rebooted: r1.state.cpus_rebooted,
      cpus_total: r1.state.cpus_total,
      player_hp: r1.state.player ? r1.state.player.h : null,
      player_dead: r1.state.player ? r1.state.player.dead : null,
      spiders_alive: r1.state.spiders_alive,
      sentries_alive: r1.state.sentries_alive,
      math_random_calls: r1.mathRandomCalls,
      hash_run1: r1.hash,
      hash_run2: r2.hash,
      double_run_match: match,
      alt_seed99_hash: altSeed.hash,
      seed_sensitive: altSeed.hash !== r1.hash,
    });

    if (!match) {
      throw new Error(`Double-run determinism FAILED for ${cfg.agentId}: ${r1.hash} !== ${r2.hash}`);
    }

    const record = {
      schema_version: '1.0',
      game_id: 'ext_underrun',
      commit_sha: PINNED_SHA,
      level_id: 'l1',
      rng_seed: 42,
      tick_rate_hz: TICK_RATE_HZ,
      actions: r1.actions,
      final_score: r1.state.cpus_rebooted,
      frames_or_moves: r1.actions.length,
      metric_label: 'cpus_rebooted',
      higher_is_better: true,
      determinism_hash: r1.hash,
      agent_id: cfg.agentId,
      verified_at: verifiedAt,
      verified_double_run: true,
      notes: cfg.notes,
      extra: {
        cpus_total: r1.state.cpus_total,
        player_hp: r1.state.player ? r1.state.player.h : null,
        player_dead: r1.state.player ? r1.state.player.dead : null,
        spiders_alive: r1.state.spiders_alive,
        sentries_alive: r1.state.sentries_alive,
        math_random_calls: r1.mathRandomCalls,
        seed99_hash: altSeed.hash,
        seed_sensitive: altSeed.hash !== r1.hash,
      },
    };

    const outPath = path.join(OUT_DIR, cfg.filename);
    fs.writeFileSync(outPath, JSON.stringify(record, null, 2) + '\n', 'utf8');
    summary.push({ agentId: cfg.agentId, outPath, hash: r1.hash, frames: r1.actions.length, score: r1.state.cpus_rebooted });
  }

  console.log('\n=== SAVED REPLAYS ===');
  for (const s of summary) console.log(s);
}

main();
