'use strict';

const fs = require('fs');
const path = require('path');
const {
  createBspRoguelikeEnv,
  PINNED_SHA,
  TICK_RATE_HZ,
} = require('./adapter');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions/runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');

const GAME_ID = 'ext_bsp_roguelike';
const LEVEL_ID = 'floor5_kills15_lat180';
const SEED_PRIMARY = 42;
const SEED_DIVERGENCE = 99;
const MAX_TICKS = 1500;
const TARGET_LEVEL = 5;
const TARGET_KILLS = 15;
const TARGET_MAX_LATENCY = 180;

const DIRS = [
  { tok: 'U', dx: 0, dy: -1 },
  { tok: 'R', dx: 1, dy: 0 },
  { tok: 'D', dx: 0, dy: 1 },
  { tok: 'L', dx: -1, dy: 0 },
];

const PROGRAM_PRIORITY = [
  'Maintenance',
  'Backup',
  'Redundancy',
  'Linter',
  'Multithread',
  'Denial_Of_Service',
  'Scavenger',
];

function isSolved(st) {
  return (
    !st.dead &&
    st.level >= TARGET_LEVEL &&
    st.enemiesSlain >= TARGET_KILLS &&
    st.latency <= TARGET_MAX_LATENCY
  );
}

function bfsNextToken(vis, isGoal, opts = {}) {
  const { player, visGrid, size, enemies, traps, firewalls } = vis;
  const avoidEnemies = Boolean(opts.avoidEnemies);
  const avoidTraps = Boolean(opts.avoidTraps);
  const allowFirewalls = Boolean(opts.allowFirewalls);

  const enemySet = new Set(enemies.map((e) => `${e.x},${e.y}`));
  const trapSet = new Set(traps.map((t) => `${t.x},${t.y}`));
  const fwSet = new Set(firewalls.map((f) => `${f.x},${f.y}`));

  const seen = new Set([`${player.x},${player.y}`]);
  const q = [{ x: player.x, y: player.y, firstTok: null }];
  while (q.length > 0) {
    const cur = q.shift();
    for (const d of DIRS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const key = `${nx},${ny}`;
      if (seen.has(key)) continue;
      if (visGrid[ny][nx] !== 0) continue; // respect fog (-1) and walls (1)
      if (!allowFirewalls && fwSet.has(key)) continue;
      const firstTok = cur.firstTok || d.tok;
      if (isGoal(nx, ny)) return firstTok;
      if (avoidEnemies && enemySet.has(key)) continue;
      if (avoidTraps && trapSet.has(key)) continue;
      seen.add(key);
      q.push({ x: nx, y: ny, firstTok });
    }
  }
  return null;
}

function makeBaselineNoopPolicy() {
  return () => 'N';
}

function makeScriptedBspExplorerPolicy() {
  let stepIdx = 0;
  let lastLevel = -1;
  let visited = new Set();

  return (env) => {
    const vis = env.getVisibleState();
    const {
      player, level, latency, memory, passwords,
      programs, installed, scripts, status,
      enemies, items, goal,
    } = vis;

    if (!player) return 'N';

    if (level !== lastLevel) {
      lastLevel = level;
      visited = new Set();
    }
    visited.add(`${player.x},${player.y}`);

    // 1. Install high-priority program if free memory slot
    if (installed.length < memory && programs.length > 0) {
      for (const p of PROGRAM_PRIORITY) {
        if (programs.includes(p) && !installed.includes(p)) {
          return `CMD:install ${p}`;
        }
      }
      for (const p of programs) {
        if (!installed.includes(p)) {
          return `CMD:install ${p}`;
        }
      }
    }

    // 2. Use helpful terminal scripts
    if (latency >= 240 && scripts.includes('Reconnect')) {
      return 'CMD:Reconnect';
    }
    if ((status.poison > 0 || status.stun > 0) && scripts.includes('AV')) {
      return 'CMD:AV';
    }
    if (enemies.length >= 2 && scripts.includes('Ping')) {
      return 'CMD:Ping';
    }
    if (enemies.length >= 2 && latency >= 200 && scripts.includes('Glitch')) {
      return 'CMD:Glitch';
    }
    if (scripts.includes('Scan') && visited.size <= 3) {
      return 'CMD:Scan';
    }

    // 3. Attack adjacent visible enemy
    for (const d of DIRS) {
      const nx = player.x + d.dx;
      const ny = player.y + d.dy;
      if (enemies.some((e) => e.x === nx && e.y === ny)) {
        return d.tok;
      }
    }

    // 4. Collect visible items (passwords/programs/scripts)
    if (items.length > 0) {
      const itemSet = new Set(items.map((it) => `${it.x},${it.y}`));
      const tok =
        bfsNextToken(vis, (x, y) => itemSet.has(`${x},${y}`), { avoidEnemies: true, avoidTraps: true, allowFirewalls: passwords > 0 }) ||
        bfsNextToken(vis, (x, y) => itemSet.has(`${x},${y}`), { avoidEnemies: false, avoidTraps: true, allowFirewalls: passwords > 0 });
      if (tok) return tok;
    }

    // 5. If we see the goal and either we're below target level or latency is getting risky, go to goal
    if (goal && (level < TARGET_LEVEL || latency > TARGET_MAX_LATENCY)) {
      const tok =
        bfsNextToken(vis, (x, y) => x === goal.x && y === goal.y, { avoidEnemies: true, avoidTraps: true, allowFirewalls: passwords > 0 }) ||
        bfsNextToken(vis, (x, y) => x === goal.x && y === goal.y, { avoidEnemies: false, avoidTraps: false, allowFirewalls: passwords > 0 });
      if (tok) return tok;
    }

    // 6. Explore nearest unvisited revealed floor cell
    const isUnvisited = (x, y) => !visited.has(`${x},${y}`);
    const tokExplore =
      bfsNextToken(vis, isUnvisited, { avoidEnemies: true, avoidTraps: true, allowFirewalls: passwords > 0 }) ||
      bfsNextToken(vis, isUnvisited, { avoidEnemies: true, avoidTraps: false, allowFirewalls: passwords > 0 }) ||
      bfsNextToken(vis, isUnvisited, { avoidEnemies: false, avoidTraps: false, allowFirewalls: passwords > 0 });
    if (tokExplore) return tokExplore;

    // 7. Engage any visible enemy
    if (enemies.length > 0) {
      const enemySet = new Set(enemies.map((e) => `${e.x},${e.y}`));
      const tok = bfsNextToken(vis, (x, y) => enemySet.has(`${x},${y}`), { avoidEnemies: false, avoidTraps: false, allowFirewalls: passwords > 0 });
      if (tok) return tok;
    }

    // 8. Go to goal if visible
    if (goal) {
      const tok = bfsNextToken(vis, (x, y) => x === goal.x && y === goal.y, { avoidEnemies: false, avoidTraps: false, allowFirewalls: passwords > 0 });
      if (tok) return tok;
    }

    // 9. Last resort: deterministic cardinal step
    const d = DIRS[stepIdx++ % DIRS.length];
    return d.tok;
  };
}

function runEpisode(seed, policy) {
  const env = createBspRoguelikeEnv(seed);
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
  const env = createBspRoguelikeEnv(seed);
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
    latencyMatch: run1.state.latency === run2.state.latency,
    killsMatch: run1.state.enemiesSlain === run2.state.enemiesSlain,
    deathTickMatch: run1.state.deathTick === run2.state.deathTick,
  };
  if (!Object.values(checks).every(Boolean)) {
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
    metric_label: 'progress_score (100*(max_level-1)+10*kills)',
    higher_is_better: true,
    determinism_hash: run1.hash,
    agent_id: agentId,
    verified_at: new Date().toISOString().slice(0, 10),
    verified_double_run: true,
    notes,
    extra: {
      solved,
      end_reason: endReason,
      max_ticks: MAX_TICKS,
      target: {
        level_min: TARGET_LEVEL,
        kills_min: TARGET_KILLS,
        latency_max: TARGET_MAX_LATENCY,
      },
      final_level: st.level,
      max_level: st.maxLevel,
      final_latency: st.latency,
      peak_latency: st.peakLatency,
      version: st.version,
      max_version: st.maxVersion,
      bits: st.bits,
      passwords: st.passwords,
      programs_installed: st.installed,
      programs_owned: st.programs,
      scripts_owned: st.scripts,
      enemies_slain: st.enemiesSlain,
      enemies_remaining_on_floor: st.enemiesRemaining,
      items_collected: st.itemsCollected,
      death_tick: st.deathTick,
      trace_sha256: `sha256:${run1.traceDigest}`,
      double_run_checks: checks,
    },
  };

  return replay;
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const noop42 = verifyAndBuildReplay(
    'baseline_noop',
    SEED_PRIMARY,
    makeBaselineNoopPolicy(),
    'Idle baseline issuing N every turn against unmodified js13kGames-Entry (BSP roguelike) in seeded Node VM.'
  );

  const explorer42 = verifyAndBuildReplay(
    'scripted_bsp_explorer',
    SEED_PRIMARY,
    makeScriptedBspExplorerPolicy(),
    'Lightweight fog-of-war BFS explorer/combat agent with terminal command usage (install/Reconnect/AV/Scan/Ping/Glitch) on seed=42.'
  );

  const explorer99 = verifyAndBuildReplay(
    'scripted_bsp_explorer',
    SEED_DIVERGENCE,
    makeScriptedBspExplorerPolicy(),
    'Seed divergence verification run (seed=99) for scripted_bsp_explorer.'
  );

  const diverged =
    explorer42.determinism_hash !== explorer99.determinism_hash ||
    explorer42.extra.trace_sha256 !== explorer99.extra.trace_sha256;

  if (!diverged) {
    throw new Error('Seed divergence check FAILED: seed=42 and seed=99 produced identical hashes!');
  }

  const noopPath = path.join(RUNS_DIR, `${GAME_ID}_baseline_noop_seed${SEED_PRIMARY}.json`);
  const exp42Path = path.join(RUNS_DIR, `${GAME_ID}_scripted_bsp_explorer_seed${SEED_PRIMARY}.json`);
  const exp99Path = path.join(RUNS_DIR, `${GAME_ID}_scripted_bsp_explorer_seed${SEED_DIVERGENCE}.json`);

  fs.writeFileSync(noopPath, JSON.stringify(noop42, null, 2) + '\n', 'utf8');
  fs.writeFileSync(exp42Path, JSON.stringify(explorer42, null, 2) + '\n', 'utf8');
  fs.writeFileSync(exp99Path, JSON.stringify(explorer99, null, 2) + '\n', 'utf8');

  const summary = {
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    max_ticks: MAX_TICKS,
    target: {
      level_min: TARGET_LEVEL,
      kills_min: TARGET_KILLS,
      latency_max: TARGET_MAX_LATENCY,
    },
    seed_divergence_check: {
      seed_a: SEED_PRIMARY,
      seed_b: SEED_DIVERGENCE,
      diverged,
      hash_a: explorer42.determinism_hash,
      hash_b: explorer99.determinism_hash,
    },
    runs: [noop42, explorer42, explorer99].map((r) => ({
      agent_id: r.agent_id,
      seed: r.rng_seed,
      solved: r.extra.solved,
      end_reason: r.extra.end_reason,
      frames_or_moves: r.frames_or_moves,
      final_score: r.final_score,
      max_level: r.extra.max_level,
      final_latency: r.extra.final_latency,
      peak_latency: r.extra.peak_latency,
      enemies_slain: r.extra.enemies_slain,
      items_collected: r.extra.items_collected,
      version: r.extra.version,
      programs_installed: r.extra.programs_installed,
      determinism_hash: r.determinism_hash,
      verified_double_run: r.verified_double_run,
    })),
  };

  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

main();
