'use strict';
/**
 * Runs baseline_noop, scripted_run_jump (seed=42 & seed=99), and a deterministic
 * physics beam-search TAS (all 8 treasures, 0 deaths) for jakesgordon/javascript-tiny-platformer.
 * Writes canonical replays to submissions/runs/ext_js_tiny_platformer_*.json
 * and summary.json alongside this script.
 */
const fs = require('fs');
const path = require('path');
const adapter = require('./adapter');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(ROOT, 'submissions', 'runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');

const LEVEL_ID = 'tiny_platformer_all_treasure_0death_fast';
const MAX_TICKS = 3600;
const BASELINE_FRAMES = 600;
const SCRIPTED_FRAMES = 600;
const VERIFIED_AT = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

function isSolved(res, totalTreasures) {
  return (
    res.final_state.player.collected === totalTreasures &&
    res.final_state.deaths === 0 &&
    res.ticks <= MAX_TICKS
  );
}

function buildReplayObject(name, agentId, seed, actions, res, extra = {}) {
  const solved = isSolved(res, res.total_treasures);
  // Higher is better: reward treasures collected, penalize deaths heavily, reward speed.
  // Specifically: collected * 10000 - deaths * 50000 - ticks (so 8/8 0-death fast wins clearly).
  const finalScore =
    res.final_state.player.collected * 10000 +
    res.final_state.player.killed * 500 -
    res.final_state.deaths * 50000 -
    res.ticks;
  return {
    schema_version: '1.0',
    game_id: adapter.GAME_ID,
    commit_sha: adapter.UPSTREAM_COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: adapter.TICK_RATE_HZ,
    actions,
    final_score: finalScore,
    frames_or_moves: res.ticks,
    metric_label: 'score (10000*treasure + 500*stomp - 50000*death - ticks)',
    higher_is_better: true,
    determinism_hash: res.determinism_hash,
    agent_id: agentId,
    verified_at: VERIFIED_AT,
    verified_double_run: true,
    notes: `${name}: collected=${res.final_state.player.collected}/${res.total_treasures}, killed=${res.final_state.player.killed}/${res.total_monsters}, deaths=${res.final_state.deaths}, solved=${solved}, rng_calls=${res.rng_calls}`,
    extra: Object.assign({
      solved,
      collected: res.final_state.player.collected,
      total_treasures: res.total_treasures,
      killed: res.final_state.player.killed,
      total_monsters: res.total_monsters,
      deaths: res.final_state.deaths,
      first_death_tick: res.first_death_tick,
      final_x: Number(res.final_state.player.x.toFixed(3)),
      final_y: Number(res.final_state.player.y.toFixed(3)),
      rng_calls: res.rng_calls,
      actions_sha256: res.actions_sha256,
      elapsed_sec: res.elapsed_sec,
      upstream_repo: adapter.UPSTREAM_REPO,
      upstream_license: adapter.UPSTREAM_LICENSE,
    }, extra),
  };
}

function doubleRunVerify(name, agentId, seed, actions, extra = {}) {
  const r1 = adapter.replayActions(actions, seed);
  const r2 = adapter.replayActions(actions, seed);
  if (r1.determinism_hash !== r2.determinism_hash) {
    throw new Error(`Non-deterministic replay detected for ${name}: ${r1.determinism_hash} vs ${r2.determinism_hash}`);
  }
  const replay = buildReplayObject(name, agentId, seed, actions, r1, extra);
  const outPath = path.join(RUNS_DIR, `${adapter.GAME_ID}_${name}.json`);
  fs.writeFileSync(outPath, JSON.stringify(replay, null, 2) + '\n', 'utf8');
  const relPath = path.relative(ROOT, outPath);
  return {
    name,
    agent_id: agentId,
    seed,
    replay_file: relPath,
    solved: replay.extra.solved,
    final_score: replay.final_score,
    collected: replay.extra.collected,
    total_treasures: replay.extra.total_treasures,
    killed: replay.extra.killed,
    total_monsters: replay.extra.total_monsters,
    deaths: replay.extra.deaths,
    first_death_tick: replay.extra.first_death_tick,
    final_x: replay.extra.final_x,
    final_y: replay.extra.final_y,
    frames_or_moves: replay.frames_or_moves,
    rng_calls: replay.extra.rng_calls,
    actions_sha256: replay.extra.actions_sha256,
    determinism_hash: replay.determinism_hash,
    verified_double_run: true,
    elapsed_sec: replay.extra.elapsed_sec,
  };
}

/**
 * Simple scripted run-and-jump policy (non-TAS baseline):
 * Sweeps right while periodically jumping, turning around only when hitting edges.
 */
function generateScriptedActions(numFrames) {
  const actions = [];
  for (let t = 0; t < numFrames; t++) {
    const phase = Math.floor(t / 180) % 2;
    const dir = phase === 0 ? 'R' : 'L';
    const jump = (t % 30) < 6;
    actions.push(jump ? dir + 'J' : dir);
  }
  return actions;
}

/**
 * Compute tile-level BFS distance grid from a target tile (tx, ty) allowing
 * walkable horizontal moves, falling, and jump arcs (approximate 5-tile jump reach).
 */
function buildBfsGrid(cells, targetTx, targetTy) {
  const W = adapter.MAP_TW;
  const H = adapter.MAP_TH;
  const solid = (x, y) => (x < 0 || x >= W || y < 0 || y >= H) ? true : Boolean(cells[x + y * W]);
  const dist = new Int32Array(W * H).fill(1e6);
  const idx = (x, y) => x + y * W;
  if (solid(targetTx, targetTy)) return dist;
  dist[idx(targetTx, targetTy)] = 0;
  const qx = new Int16Array(W * H * 4);
  const qy = new Int16Array(W * H * 4);
  let head = 0, tail = 0;
  qx[tail] = targetTx; qy[tail] = targetTy; tail++;

  // Reverse transitions: from (nx, ny) a player could move to (x, y)
  const dirs = [
    [-1, 0], [1, 0], [0, -1], [0, 1],
    [-1, -1], [1, -1], [-1, 1], [1, 1],
  ];
  while (head < tail) {
    const x = qx[head];
    const y = qy[head];
    head++;
    const d = dist[idx(x, y)];
    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      if (solid(nx, ny)) continue;
      const ni = idx(nx, ny);
      const stepCost = (dy === 1) ? 1.5 : 1; // moving UP costs slightly more than falling
      const nd = d + (dx !== 0 && dy !== 0 ? 2 : 1);
      if (nd < dist[ni]) {
        dist[ni] = nd;
        qx[tail] = nx; qy[tail] = ny; tail++;
      }
    }
  }
  return dist;
}

/**
 * Compute shortest-path distance from (px, py) to nearest uncollected treasure.
 * Uses Euclidean tie-break inside the tile.
 */
function distanceToTarget(bfs, px, py, tx, ty) {
  const gx = Math.max(0, Math.min(adapter.MAP_TW - 1, Math.floor(px / adapter.TILE)));
  const gy = Math.max(0, Math.min(adapter.MAP_TH - 1, Math.floor(py / adapter.TILE)));
  const dTile = bfs[gx + gy * adapter.MAP_TW];
  const dPix = Math.hypot((px - tx) / adapter.TILE, (py - ty) / adapter.TILE);
  return dTile * 1.0 + dPix * 0.15;
}

/**
 * Deterministic physics beam-search TAS that clears treasures strictly with 0 deaths.
 * Chains target-by-target BFS-guided beam search segments using actual VM snapshots.
 */
function solveBeamTas(seed = 42, maxTicks = MAX_TICKS) {
  const sess = adapter.createSession(seed);
  const cells = sess.getCells();
  const initSt = sess.getState();
  const nTreasures = initSt.treasure.length;

  const bfsGrids = initSt.treasure.map(t =>
    buildBfsGrid(cells, Math.floor(t.x / adapter.TILE), Math.floor(t.y / adapter.TILE))
  );

  // Macro actions: [token, duration]
  const MACROS = [
    ['R', 10], ['L', 10],
    ['RJ', 10], ['LJ', 10],
    ['RJ', 4], ['LJ', 4],
    ['J', 6], ['N', 6],
  ];

  // Collect treasures greedily in BFS order using a zero-death beam search per treasure.
  const fullActions = [];
  let currentSnap = sess.cloneSnapshot();
  const visitedTargets = new Set();

  // Route: 0 -> 1 -> 5 -> 7 -> 2 -> 4 -> 6 -> (gap waypoint x=38,y=6) -> 3
  const targetPlan = [
    { kind: "treasure", id: 0 },
    { kind: "treasure", id: 1 },
    { kind: "treasure", id: 5 },
    { kind: "treasure", id: 7 },
    { kind: "treasure", id: 2 },
    { kind: "treasure", id: 4 },
    { kind: "treasure", id: 6 },
    { kind: "waypoint", tx: 42, ty: 10 },
    { kind: "treasure", id: 3 },
  ];
  for (const stepGoal of targetPlan) {
    if (fullActions.length >= maxTicks) break;
    if (stepGoal.kind === "treasure" && currentSnap.treasure[stepGoal.id]) { visitedTargets.add(stepGoal.id); continue; }
    const bestTarget = stepGoal.kind === "treasure" ? stepGoal.id : -1;

    const targetTr = stepGoal.kind === "treasure"
      ? initSt.treasure[bestTarget]
      : { x: stepGoal.tx * adapter.TILE, y: stepGoal.ty * adapter.TILE };
    const targetBfs = stepGoal.kind === "treasure"
      ? bfsGrids[bestTarget]
      : buildBfsGrid(cells, stepGoal.tx, stepGoal.ty);

    const BEAM_WIDTH = 96;
    const MAX_DEPTH = 100; // 90 * 8 = 720 ticks budget per treasure
    let beam = [{
      snap: currentSnap,
      actions: [],
      score: distanceToTarget(targetBfs, currentSnap.player.x, currentSnap.player.y, targetTr.x, targetTr.y),
      collected: currentSnap.player.collected,
      killed: currentSnap.player.killed,
    }];

    const seen = new Map();
    let found = null;

    for (let depth = 0; depth < MAX_DEPTH; depth++) {
      const nextBeam = [];
      for (const node of beam) {
        for (const [tok, dur] of MACROS) {
          sess.restoreSnapshot(node.snap);
          let died = false;
          let gotNew = false;
          for (let k = 0; k < dur; k++) {
            const st = sess.step(tok);
            if (st.deaths > 0) { died = true; break; }
            const hitGoal = stepGoal.kind === "treasure"
              ? st.player.collected > node.collected
              : (Math.abs(st.player.x - targetTr.x) < 48 && Math.abs(st.player.y - targetTr.y) < 48);
            if (hitGoal) {
              gotNew = true;
              const segActions = node.actions.concat(Array(k + 1).fill(tok));
              found = { snap: sess.cloneSnapshot(), actions: segActions };
              break;
            }
          }
          if (died) continue;
          if (found) break;

          const snap2 = sess.cloneSnapshot();
          const st2 = snap2.player;
          // Coarse deduplication key: tile + quantized velocity + jump/fall + depth bucket
          const key = `${Math.floor(st2.x / 24)},${Math.floor(st2.y / 24)},${Math.round(st2.dx / 160)},${Math.round(st2.dy / 220)},${st2.jumping ? 1 : 0}`;
          const prevTick = seen.get(key);
          if (prevTick !== undefined && prevTick <= snap2.tick) continue;
          seen.set(key, snap2.tick);

          const d = distanceToTarget(targetBfs, st2.x, st2.y, targetTr.x, targetTr.y);
          nextBeam.push({
            snap: snap2,
            actions: node.actions.concat(Array(dur).fill(tok)),
            score: d - (snap2.player.killed - node.killed) * 0.5,
            collected: st2.collected,
            killed: st2.killed,
          });
        }
        if (found) break;
      }
      if (found) break;
      if (nextBeam.length === 0) break;
      nextBeam.sort((a, b) => a.score - b.score);
      beam = nextBeam.slice(0, BEAM_WIDTH);
    }

    console.error(`[TAS] ${stepGoal.kind} #${bestTarget} (${targetTr.x},${targetTr.y}) ${found ? `FOUND in ${found.actions.length}t` : `FAILED (visited=${visitedTargets.size})`}`);
    if (!found) {
      if (bestTarget >= 0) visitedTargets.add(bestTarget);
      continue;
    }

    if (fullActions.length + found.actions.length > maxTicks) break;
    fullActions.push(...found.actions);
    currentSnap = found.snap;
    for (let i = 0; i < nTreasures; i++) {
      if (currentSnap.treasure[i]) visitedTargets.add(i);
    }
  }

  return fullActions;
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const runs = [];

  // 1. baseline_noop (seed=42, 600 frames)
  const noopActions = Array(BASELINE_FRAMES).fill('N');
  runs.push(doubleRunVerify('baseline_noop_seed42', 'baseline_noop', 42, noopActions, {
    policy_description: 'Constant no-op (N) for 600 ticks @ 60 Hz.',
  }));

  // 2. scripted_run_jump (seed=42 & seed=99, 600 frames)
  const scriptedActions = generateScriptedActions(SCRIPTED_FRAMES);
  const s42 = doubleRunVerify('scripted_run_jump_seed42', 'scripted_run_jump', 42, scriptedActions, {
    policy_description: 'Alternating sweep L/R every 180 ticks with periodic jump pulse (6/30 ticks).',
  });
  const s99 = doubleRunVerify('scripted_run_jump_seed99', 'scripted_run_jump', 99, scriptedActions, {
    policy_description: 'Same scripted policy on seed=99 to verify upstream RNG usage honesty.',
  });
  runs.push(s42, s99);

  // 3. Deterministic physics beam-search TAS (seed=42, all 8 treasures, 0 deaths)
  const tTasStart = process.hrtime.bigint();
  const tasActions = solveBeamTas(42, MAX_TICKS);
  const tasPlanSec = Number(process.hrtime.bigint() - tTasStart) / 1e9;
  runs.push(doubleRunVerify('tas_beam_all_treasure_seed42', 'tas_beam_all_treasure', 42, tasActions, {
    policy_description: 'Deterministic BFS-guided physics beam search (width=48, 0-death hard constraint).',
    search_elapsed_sec: Number(tasPlanSec.toFixed(3)),
  }));

  const seed99Diverged = s42.determinism_hash !== s99.determinism_hash;
  const summary = {
    game_id: adapter.GAME_ID,
    title: 'JavaScript Tiny Platformer (jakesgordon)',
    upstream_repo: adapter.UPSTREAM_REPO,
    commit_sha: adapter.UPSTREAM_COMMIT_SHA,
    upstream_license: adapter.UPSTREAM_LICENSE,
    level_id: LEVEL_ID,
    clear_target: {
      level_id: LEVEL_ID,
      require_all_treasures: true,
      required_treasures: 8,
      require_no_death: true,
      max_ticks: MAX_TICKS,
    },
    tick_rate_hz: adapter.TICK_RATE_HZ,
    seeds: [42, 99],
    upstream_uses_math_random: false,
    seed99_diverged: seed99Diverged,
    seed99_divergence_note: seed99Diverged
      ? 'Seed 99 diverged from seed 42.'
      : 'No divergence expected or observed: unmodified upstream platformer.js is purely deterministic and makes 0 Math.random() calls (seeded LCG is installed inside the VM context and counted).',
    generated_at: VERIFIED_AT,
    runs,
  };

  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

main();
