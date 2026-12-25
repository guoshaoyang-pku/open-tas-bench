'use strict';
/**
 * Multi-route visit-order optimizer + tick-exact wide physics beam search
 * for ext_js_tiny_platformer_speedrun.
 * Reuses ext_js_tiny_platformer/adapter.js strictly read-only for final
 * double-run SHA-256 verification.
 */
const fs = require('fs');
const path = require('path');
const adapter = require('../ext_js_tiny_platformer/adapter');
const fast = require('./fast_sim');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(ROOT, 'submissions', 'runs');
const SUMMARY_PATH = path.join(__dirname, 'summary.json');

const LEVEL_ID = 'tiny_platformer_all_treasure_0death_fast';
const MAX_TICKS = 3600;
const BASELINE_TICKS = 1626;
const BASELINE_SCORE = 79874;
const VERIFIED_AT = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

function buildBfsGrid(cells, targetTx, targetTy, upCost = 1.6, downCost = 1.0) {
  const W = fast.MAP_TW;
  const H = fast.MAP_TH;
  const solid = (x, y) => (x < 0 || x >= W || y < 0 || y >= H) ? true : Boolean(cells[x + y * W]);
  const dist = new Float32Array(W * H).fill(1e6);
  const idx = (x, y) => x + y * W;
  if (solid(targetTx, targetTy)) return dist;
  dist[idx(targetTx, targetTy)] = 0;

  // Simple Dijkstra-like queue using buckets isn't needed; 64x48=3072 cells is tiny.
  // Use SPFA queue for weighted grid.
  const QSIZE = W * H * 4;
  const q = new Int32Array(QSIZE);
  const inQ = new Uint8Array(W * H);
  let head = 0, tail = 0;
  const start = idx(targetTx, targetTy);
  q[tail] = start; tail = (tail + 1) % QSIZE;
  inQ[start] = 1;

  // Reverse step: from (nx, ny) player moves to (x, y)
  const dirs = [
    [-1, 0, 1.0],
    [1, 0, 1.0],
    [0, 1, upCost],     // player moves UP (ny -> y = ny - 1)
    [0, -1, downCost],  // player moves DOWN (ny -> y = ny + 1)
  ];
  while (head !== tail) {
    const cur = q[head]; head = (head + 1) % QSIZE;
    inQ[cur] = 0;
    const x = cur % W;
    const y = (cur / W) | 0;
    const d = dist[cur];
    for (let i = 0; i < dirs.length; i++) {
      const nx = x + dirs[i][0];
      const ny = y + dirs[i][1];
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      if (solid(nx, ny)) continue;
      const ni = idx(nx, ny);
      const nd = d + dirs[i][2];
      if (nd + 1e-4 < dist[ni]) {
        dist[ni] = nd;
        if (!inQ[ni]) {
          q[tail] = ni; tail = (tail + 1) % QSIZE;
          inQ[ni] = 1;
        }
      }
    }
  }
  return dist;
}

function evalHeuristic(bfs, st, tx, ty, startKilled) {
  const p = st.p;
  const gx = Math.max(0, Math.min(fast.MAP_TW - 1, Math.floor(p.x / fast.TILE)));
  const gy = Math.max(0, Math.min(fast.MAP_TH - 1, Math.floor(p.y / fast.TILE)));
  const dTile = bfs[gx + gy * fast.MAP_TW];
  const dPix = Math.hypot((p.x - tx) / fast.TILE, (p.y - ty) / fast.TILE);
  // Small bonus for speed and stomping monsters along the way
  return dTile * 1.0 + dPix * 0.25 - (st.killed - startKilled) * 0.6;
}

/**
 * Tick-layered beam search (1 tick per layer) using fast_sim.
 * Because jumping in platformer.js is purely edge-triggered on grounded frames,
 * airborne frames only branch on {N, L, R} while grounded frames branch on all 6.
 */
function searchSegment(cells, startState, goal, bfsCache, opts = {}) {
  const beamWidth = opts.beamWidth || 400;
  const maxTicks = opts.maxTicks || 420;
  const actionStep = opts.actionStep || 1; // 1 = exact tick branching!

  const isTreasure = goal.kind === 'treasure';
  const targetTx = isTreasure ? Math.floor(startState.tCoords[goal.id][0] / fast.TILE) : goal.tx;
  const targetTy = isTreasure ? Math.floor(startState.tCoords[goal.id][1] / fast.TILE) : goal.ty;
  const targetX = isTreasure ? startState.tCoords[goal.id][0] : goal.tx * fast.TILE;
  const targetY = isTreasure ? startState.tCoords[goal.id][1] : goal.ty * fast.TILE;
  const wpTol = goal.tol || 36;

  if (isTreasure && ((startState.tMask >>> goal.id) & 1)) {
    return { state: fast.cloneState(startState), actions: [], ticks: 0 };
  }

  const cacheKey = `${targetTx},${targetTy}`;
  let bfs = bfsCache.get(cacheKey);
  if (!bfs) {
    bfs = buildBfsGrid(cells, targetTx, targetTy);
    bfsCache.set(cacheKey, bfs);
  }

  const startKilled = startState.killed;
  let beam = [{
    state: fast.cloneState(startState),
    actions: [],
    score: evalHeuristic(bfs, startState, targetX, targetY, startKilled),
  }];

  const GROUND_ACTS = [2, 1, 5, 4, 3, 0]; // R, L, RJ, LJ, J, N
  const AIR_ACTS = [2, 1, 0];             // R, L, N

  for (let t = 0; t < maxTicks; t += actionStep) {
    const nextMap = new Map();
    const nextBeam = [];

    for (let bi = 0; bi < beam.length; bi++) {
      const node = beam[bi];
      const canJump = !node.state.p.jumping && !node.state.p.falling;
      const acts = canJump ? GROUND_ACTS : AIR_ACTS;

      for (let ai = 0; ai < acts.length; ai++) {
        const act = acts[ai];
        const st = fast.cloneState(node.state);
        const died = fast.stepState(st, cells, act);
        if (died) continue;

        const hit = isTreasure
          ? Boolean((st.tMask >>> goal.id) & 1)
          : (Math.abs(st.p.x - targetX) <= wpTol && Math.abs(st.p.y - targetY) <= wpTol);

        if (hit) {
          return {
            state: st,
            actions: node.actions.concat(act),
            ticks: t + 1,
          };
        }

        // Spatial + velocity dedup bucket (keeps best heuristic state per bucket)
        const p = st.p;
        const kx = (p.x / 16) | 0;
        const ky = (p.y / 16) | 0;
        const kdx = Math.max(-32, Math.min(32, Math.round(p.dx / 16)));
        const kdy = Math.max(-15, Math.min(15, Math.round(p.dy / 140)));
        const kstate = (p.jumping ? 2 : 0) | (p.falling ? 1 : 0);
        // String key avoids integer overflow and keeps exact velocity-sign buckets (R vs N vs L never collide!)
        const key = `${kx},${ky},${kdx},${kdy},${kstate},${st.killed}`;

        const sc = evalHeuristic(bfs, st, targetX, targetY, startKilled);
        const prev = nextMap.get(key);
        if (prev === undefined || sc < prev.score) {
          const entry = { state: st, actions: node.actions.concat(act), score: sc };
          nextMap.set(key, entry);
        }
      }
    }

    if (nextMap.size === 0) break;
    for (const v of nextMap.values()) nextBeam.push(v);
    nextBeam.sort((a, b) => a.score - b.score);
    if (nextBeam.length > beamWidth) {
      // Diversity pruning: cap states per spatial tile (tx, ty) so the beam never
      // hoards all slots oscillating inside one local-minimum tile!
      const perTile = new Map();
      const picked = [];
      const overflow = [];
      const MAX_PER_TILE = opts.maxPerTile || 6;
      for (let i = 0; i < nextBeam.length; i++) {
        const item = nextBeam[i];
        const tkey = (((item.state.p.x / 24) | 0) << 10) | ((item.state.p.y / 24) | 0);
        const cnt = perTile.get(tkey) || 0;
        if (cnt < MAX_PER_TILE && picked.length < beamWidth) {
          perTile.set(tkey, cnt + 1);
          picked.push(item);
        } else {
          overflow.push(item);
        }
      }
      for (let i = 0; i < overflow.length && picked.length < beamWidth; i++) {
        picked.push(overflow[i]);
      }
      beam = picked;
    } else {
      beam = nextBeam;
    }
  }

  return null;
}

function runRoute(env, route, beamWidth, bfsCache, label) {
  let state = fast.makeInitialState(env);
  const allActions = [];
  const segLog = [];
  for (const goal of route) {
    const res = searchSegment(env.cells, state, goal, bfsCache, { beamWidth, maxTicks: 500 });
    if (!res) {
      return { ok: false, label, failedAt: goal, ticks: allActions.length, segLog };
    }
    for (let i = 0; i < res.actions.length; i++) allActions.push(res.actions[i]);
    segLog.push(`${goal.kind === 'treasure' ? 'T' + goal.id : `wp(${goal.tx},${goal.ty})`}:${res.ticks}t`);
    state = res.state;
  }
  const score = state.collected * 10000 + state.killed * 500 - state.tick;
  return {
    ok: state.collected === 8,
    label,
    ticks: state.tick,
    collected: state.collected,
    killed: state.killed,
    score,
    actions: allActions.map(c => fast.ACTION_STR[c]),
    segLog,
  };
}

function buildReplayObject(name, agentId, seed, actions, res, extra = {}) {
  const solved = (
    res.final_state.player.collected === res.total_treasures &&
    res.final_state.deaths === 0 &&
    res.ticks <= MAX_TICKS
  );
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
    notes: `${name}: collected=${res.final_state.player.collected}/${res.total_treasures}, killed=${res.final_state.player.killed}/${res.total_monsters}, deaths=${res.final_state.deaths}, solved=${solved}, tick_delta_vs_1626=${res.ticks - BASELINE_TICKS}, rng_calls=${res.rng_calls}`,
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
      baseline_ticks: BASELINE_TICKS,
      baseline_score: BASELINE_SCORE,
      tick_delta_vs_baseline: res.ticks - BASELINE_TICKS,
      score_delta_vs_baseline: finalScore - BASELINE_SCORE,
      upstream_repo: adapter.UPSTREAM_REPO,
      upstream_license: adapter.UPSTREAM_LICENSE,
    }, extra),
  };
}

function main() {
  const env = fast.createFastEnv();
  const bfsCache = new Map();

  const T = id => ({ kind: 'treasure', id });
  const WP = (tx, ty, tol = 40) => ({ kind: 'waypoint', tx, ty, tol });

  const ROUTES = [
    // T1 -> T5 via right edge of wall (x=27..35), then T7 -> T2 -> T3 -> wp(42,10) -> T4 -> T6 (ENDS AT T6!)
    { name: "R_end6_v1", seq: [T(0), T(1), WP(32, 36, 48), T(5), T(7), WP(45, 15, 64), T(2), WP(42, 10, 64), T(3), WP(42, 10, 64), T(4), T(6)] },
    // Same, grabbing T3 BEFORE T2 via top-mid gap
    { name: "R_end6_v2", seq: [T(0), T(1), WP(32, 36, 48), T(5), T(7), WP(45, 15, 64), WP(42, 10, 64), T(3), T(2), WP(42, 10, 64), T(4), T(6)] },
    // Grab T3 from wp(43,14) on the way UP to T2, then T4 -> T6!
    { name: "R_end6_v3", seq: [T(0), T(1), WP(34, 39, 48), T(5), T(7), WP(45, 15, 64), WP(34, 13, 64), T(3), WP(44, 15, 64), T(2), WP(42, 10, 64), T(4), T(6)] },
    // Baseline order: T0->T1->T5->T7->T2->T4->T6->T3
    { name: "R_orig_wp", seq: [T(0), T(1), WP(34, 39, 48), T(5), T(7), WP(45, 15, 64), T(2), WP(42, 10, 64), T(4), T(6), WP(42, 10, 64), T(3)] },
    // T1 -> T5 via x=28,y=41 -> x=29,y=36
    { name: "R_end6_v4", seq: [T(0), T(1), WP(35, 39, 64), T(5), T(7), WP(45, 19, 64), WP(45, 15, 64), WP(42, 10, 64), T(3), WP(42, 10, 64), T(2), WP(42, 10, 64), T(4), T(6)] },
  ];

  const t0 = Date.now();
  const results = [];
  for (const r of ROUTES) {
    const res = runRoute(env, r.seq, 450, bfsCache, r.name);
    results.push({ route: r, res });
    if (res.ok) {
      console.log(`[PASS] ${r.name.padEnd(28)} ticks=${res.ticks} (${(res.ticks/60).toFixed(2)}s) delta=${res.ticks - BASELINE_TICKS} killed=${res.killed} score=${res.score} | ${res.segLog.join(' ')}`);
    } else {
      console.log(`[FAIL] ${r.name.padEnd(28)} failedAt=${JSON.stringify(res.failedAt)} ticks=${res.ticks} | ${res.segLog.join(' ')}`);
    }
  }

  const passing = results.filter(x => x.res.ok);
  passing.sort((a, b) => a.res.ticks - b.res.ticks);
  if (passing.length === 0) {
    console.error('No passing route found!');
    process.exit(1);
  }

  // Re-run top 2 routes with WIDER beam width (700) to squeeze out even more ticks!
  console.log('\n--- WIDE BEAM REFINEMENT (width=700) ---');
  let best = passing[0].res;
  let bestName = passing[0].route.name;
  for (const cand of passing.slice(0, 3)) {
    const wide = runRoute(env, cand.route.seq, 800, bfsCache, cand.route.name + '_w800');
    if (wide.ok) {
      console.log(`[WIDE] ${wide.label.padEnd(32)} ticks=${wide.ticks} (${(wide.ticks/60).toFixed(2)}s) delta=${wide.ticks - BASELINE_TICKS} killed=${wide.killed} score=${wide.score} | ${wide.segLog.join(' ')}`);
      if (wide.ticks < best.ticks || (wide.ticks === best.ticks && wide.score > best.score)) {
        best = wide;
        bestName = wide.label;
      }
    }
  }

  // Also test without waypoint for best route!
  const searchSec = Number(((Date.now() - t0) / 1000).toFixed(3));
  console.log(`\nBEST FOUND: ${bestName} -> ${best.ticks} ticks (${(best.ticks/60).toFixed(2)}s), score=${best.score}, killed=${best.killed}, search=${searchSec}s`);

  // Double-run SHA-256 verification using unmodified read-only adapter.js
  const v1 = adapter.replayActions(best.actions, 42);
  const v2 = adapter.replayActions(best.actions, 42);
  if (v1.determinism_hash !== v2.determinism_hash) {
    throw new Error(`Non-deterministic replay! ${v1.determinism_hash} vs ${v2.determinism_hash}`);
  }
  console.log(`DOUBLE-RUN SHA-256 VERIFIED: ${v1.determinism_hash}`);
  console.log(`  collected=${v1.final_state.player.collected}/8, killed=${v1.final_state.player.killed}/8, deaths=${v1.final_state.deaths}, ticks=${v1.ticks}, delta=${v1.ticks - BASELINE_TICKS}`);

  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const runName = 'tas_speedrun_seed42';
  const replay = buildReplayObject(runName, 'tas_speedrun_beam', 42, best.actions, v1, {
    policy_description: `Multi-route visit-order optimization + tick-exact physics beam search (best=${bestName}, width=700, 0-death hard constraint).`,
    route_name: bestName,
    segment_log: best.segLog,
    search_elapsed_sec: searchSec,
  });

  const outPath = path.join(RUNS_DIR, `ext_js_tiny_platformer_speedrun_${runName}.json`);
  fs.writeFileSync(outPath, JSON.stringify(replay, null, 2) + '\n', 'utf8');

  const summary = {
    game_id: 'ext_js_tiny_platformer_speedrun',
    base_game_id: adapter.GAME_ID,
    title: 'JavaScript Tiny Platformer Speedrun (all 8 treasures, 0 deaths)',
    upstream_repo: adapter.UPSTREAM_REPO,
    commit_sha: adapter.UPSTREAM_COMMIT_SHA,
    upstream_license: adapter.UPSTREAM_LICENSE,
    level_id: LEVEL_ID,
    tick_rate_hz: adapter.TICK_RATE_HZ,
    seed: 42,
    baseline_reference: {
      replay_file: 'submissions/runs/ext_js_tiny_platformer_tas_beam_all_treasure_seed42.json',
      ticks: BASELINE_TICKS,
      seconds: Number((BASELINE_TICKS / 60).toFixed(2)),
      final_score: BASELINE_SCORE,
    },
    best_run: {
      replay_file: path.relative(ROOT, outPath),
      route_name: bestName,
      segment_log: best.segLog,
      solved: replay.extra.solved,
      ticks: v1.ticks,
      seconds: Number((v1.ticks / 60).toFixed(2)),
      tick_delta_vs_1626: v1.ticks - BASELINE_TICKS,
      final_score: replay.final_score,
      score_delta_vs_79874: replay.final_score - BASELINE_SCORE,
      collected: v1.final_state.player.collected,
      killed: v1.final_state.player.killed,
      deaths: v1.final_state.deaths,
      rng_calls: v1.rng_calls,
      actions_sha256: v1.actions_sha256,
      determinism_hash: v1.determinism_hash,
      verified_double_run: true,
      elapsed_sec: v1.elapsed_sec,
      search_elapsed_sec: searchSec,
    },
    generated_at: VERIFIED_AT,
  };
  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(`Wrote ${path.relative(ROOT, outPath)} and summary.json`);
}

main();
