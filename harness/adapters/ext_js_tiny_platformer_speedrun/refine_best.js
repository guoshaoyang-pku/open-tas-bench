'use strict';
/**
 * Targeted waypoint-grid + beam-width + stomp-vs-speed optimizer
 * for ext_js_tiny_platformer_speedrun (strictly beats 1,626t and score 79,874).
 * Reuses unmodified ext_js_tiny_platformer/adapter.js strictly read-only.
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
  const W = fast.MAP_TW, H = fast.MAP_TH;
  const solid = (x, y) => (x < 0 || x >= W || y < 0 || y >= H) ? true : Boolean(cells[x + y * W]);
  const dist = new Float32Array(W * H).fill(1e6);
  const idx = (x, y) => x + y * W;
  if (solid(targetTx, targetTy)) return dist;
  dist[idx(targetTx, targetTy)] = 0;

  const QSIZE = W * H * 4;
  const q = new Int32Array(QSIZE);
  const inQ = new Uint8Array(W * H);
  let head = 0, tail = 0;
  const start = idx(targetTx, targetTy);
  q[tail] = start; tail = (tail + 1) % QSIZE; inQ[start] = 1;

  const dirs = [[-1, 0, 1.0], [1, 0, 1.0], [0, 1, upCost], [0, -1, downCost]];
  while (head !== tail) {
    const cur = q[head]; head = (head + 1) % QSIZE; inQ[cur] = 0;
    const x = cur % W, y = (cur / W) | 0, d = dist[cur];
    for (let i = 0; i < 4; i++) {
      const nx = x + dirs[i][0], ny = y + dirs[i][1];
      if (nx < 0 || nx >= W || ny < 0 || ny >= H || solid(nx, ny)) continue;
      const ni = idx(nx, ny), nd = d + dirs[i][2];
      if (nd + 1e-4 < dist[ni]) {
        dist[ni] = nd;
        if (!inQ[ni]) { q[tail] = ni; tail = (tail + 1) % QSIZE; inQ[ni] = 1; }
      }
    }
  }
  return dist;
}

function evalHeuristic(bfs, st, tx, ty, startKilled, stompWeight = 0.6) {
  const p = st.p;
  const gx = Math.max(0, Math.min(fast.MAP_TW - 1, Math.floor(p.x / fast.TILE)));
  const gy = Math.max(0, Math.min(fast.MAP_TH - 1, Math.floor(p.y / fast.TILE)));
  const dTile = bfs[gx + gy * fast.MAP_TW];
  const dPix = Math.hypot((p.x - tx) / fast.TILE, (p.y - ty) / fast.TILE);
  return dTile * 1.0 + dPix * 0.22 - (st.killed - startKilled) * stompWeight;
}

function searchSegment(cells, startState, goal, bfsCache, opts = {}) {
  const beamWidth = opts.beamWidth || 600;
  const maxTicks = opts.maxTicks || 420;
  const stompWeight = opts.stompWeight !== undefined ? opts.stompWeight : 0.6;
  const maxPerTile = opts.maxPerTile || 6;

  const isTreasure = goal.kind === 'treasure';
  const targetTx = isTreasure ? Math.floor(startState.tCoords[goal.id][0] / fast.TILE) : goal.tx;
  const targetTy = isTreasure ? Math.floor(startState.tCoords[goal.id][1] / fast.TILE) : goal.ty;
  const targetX = isTreasure ? startState.tCoords[goal.id][0] : goal.tx * fast.TILE;
  const targetY = isTreasure ? startState.tCoords[goal.id][1] : goal.ty * fast.TILE;
  const wpTol = goal.tol || 48;

  if (isTreasure && ((startState.tMask >>> goal.id) & 1)) {
    return { state: fast.cloneState(startState), actions: [], ticks: 0 };
  }

  const cacheKey = `${targetTx},${targetTy}`;
  let bfs = bfsCache.get(cacheKey);
  if (!bfs) { bfs = buildBfsGrid(cells, targetTx, targetTy); bfsCache.set(cacheKey, bfs); }

  const startKilled = startState.killed;
  let beam = [{
    state: fast.cloneState(startState),
    actions: [],
    score: evalHeuristic(bfs, startState, targetX, targetY, startKilled, stompWeight),
  }];

  const GROUND_ACTS = [2, 1, 5, 4, 3, 0]; // R, L, RJ, LJ, J, N
  const AIR_ACTS = [2, 1, 0];             // R, L, N

  for (let t = 0; t < maxTicks; t++) {
    const nextMap = new Map();
    const nextBeam = [];

    for (let bi = 0; bi < beam.length; bi++) {
      const node = beam[bi];
      const canJump = !node.state.p.jumping && !node.state.p.falling;
      const acts = canJump ? GROUND_ACTS : AIR_ACTS;

      for (let ai = 0; ai < acts.length; ai++) {
        const act = acts[ai];
        const st = fast.cloneState(node.state);
        if (fast.stepState(st, cells, act)) continue;

        const hit = isTreasure
          ? Boolean((st.tMask >>> goal.id) & 1)
          : (Math.abs(st.p.x - targetX) <= wpTol && Math.abs(st.p.y - targetY) <= wpTol);

        if (hit) {
          return { state: st, actions: node.actions.concat(act), ticks: t + 1 };
        }

        const p = st.p;
        const kx = (p.x / 16) | 0;
        const ky = (p.y / 16) | 0;
        const kdx = Math.max(-32, Math.min(32, Math.round(p.dx / 16)));
        const kdy = Math.max(-15, Math.min(15, Math.round(p.dy / 140)));
        const kstate = (p.jumping ? 2 : 0) | (p.falling ? 1 : 0);
        const key = `${kx},${ky},${kdx},${kdy},${kstate},${st.killed}`;

        const sc = evalHeuristic(bfs, st, targetX, targetY, startKilled, stompWeight);
        const prev = nextMap.get(key);
        if (prev === undefined || sc < prev.score) {
          nextMap.set(key, { state: st, actions: node.actions.concat(act), score: sc });
        }
      }
    }

    if (nextMap.size === 0) break;
    for (const v of nextMap.values()) nextBeam.push(v);
    nextBeam.sort((a, b) => a.score - b.score);
    if (nextBeam.length > beamWidth) {
      const perTile = new Map();
      const picked = [], overflow = [];
      for (let i = 0; i < nextBeam.length; i++) {
        const item = nextBeam[i];
        const tkey = (((item.state.p.x / 24) | 0) << 10) | ((item.state.p.y / 24) | 0);
        const cnt = perTile.get(tkey) || 0;
        if (cnt < maxPerTile && picked.length < beamWidth) {
          perTile.set(tkey, cnt + 1);
          picked.push(item);
        } else {
          overflow.push(item);
        }
      }
      for (let i = 0; i < overflow.length && picked.length < beamWidth; i++) picked.push(overflow[i]);
      beam = picked;
    } else {
      beam = nextBeam;
    }
  }
  return null;
}

function runRoute(env, seq, opts, bfsCache, label) {
  let state = fast.makeInitialState(env);
  const actions = [];
  const segLog = [];
  for (const goal of seq) {
    const res = searchSegment(env.cells, state, goal, bfsCache, opts);
    if (!res) return { ok: false, label, failedAt: goal, ticks: actions.length, segLog };
    for (let i = 0; i < res.actions.length; i++) actions.push(res.actions[i]);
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
    actions: actions.map(c => fast.ACTION_STR[c]),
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
  const t0 = Date.now();
  const env = fast.createFastEnv();
  const bfsCache = new Map();
  const T = id => ({ kind: 'treasure', id });
  const WP = (tx, ty, tol = 48) => ({ kind: 'waypoint', tx, ty, tol });

  const candidates = [
    // Variant A: wp(34,39) over wall + wp(45,15) + T2 + wp(42,10) + T3 + wp(42,10) + T4 + T6
    { name: 'A_wp34_39_w600_s06', opts: { beamWidth: 600, stompWeight: 0.6 }, seq: [T(0), T(1), WP(34, 39, 64), T(5), T(7), WP(45, 15, 64), T(2), WP(42, 10, 64), T(3), WP(42, 10, 64), T(4), T(6)] },
    // Variant B: wp(34,39) with HIGHER stomp preference (target +1-2 stomps = +500-1000 score!)
    { name: 'B_wp34_39_w600_s30', opts: { beamWidth: 600, stompWeight: 3.0 }, seq: [T(0), T(1), WP(34, 39, 64), T(5), T(7), WP(45, 15, 64), T(2), WP(42, 10, 64), T(3), WP(42, 10, 64), T(4), T(6)] },
    // Variant C: wp(39,39) right on the stairs to T5
    { name: 'C_wp39_39_w600_s06', opts: { beamWidth: 600, stompWeight: 0.6 }, seq: [T(0), T(1), WP(39, 39, 64), T(5), T(7), WP(45, 15, 64), T(2), WP(42, 10, 64), T(3), WP(42, 10, 64), T(4), T(6)] },
    // Variant D: wp(27,36) jump directly right-edge up onto T5 platform!
    { name: 'D_wp27_36_w600_s06', opts: { beamWidth: 600, stompWeight: 0.6 }, seq: [T(0), T(1), WP(27, 36, 48), T(5), T(7), WP(45, 15, 64), T(2), WP(42, 10, 64), T(3), WP(42, 10, 64), T(4), T(6)] },
    // Variant E: wp(34,39) + stomp=1.8 + wider beam 800 + NO wp(42,10) after T3 (go direct to T4!)
    { name: 'E_wp34_39_directT4_w600', opts: { beamWidth: 600, stompWeight: 1.8 }, seq: [T(0), T(1), WP(34, 39, 64), T(5), T(7), WP(45, 15, 64), T(2), WP(42, 10, 64), T(3), T(4), T(6)] },
    // Variant F: wp(34,39) + wp(45,15) + T2 + direct T3 + wp(44,10) + T4 + T6
    { name: 'F_wp34_39_directT3_w600', opts: { beamWidth: 600, stompWeight: 0.6 }, seq: [T(0), T(1), WP(34, 39, 64), T(5), T(7), WP(45, 15, 64), T(2), T(3), WP(44, 10, 64), T(4), T(6)] },
    // Variant G: wp(34,39) + wp(45,15) + T2 + wp(42,10) + T3 + wp(44,10) + T4 + T6 (speed-only stomp=0)
    { name: 'G_wp34_39_w900_s00', opts: { beamWidth: 900, stompWeight: 0.0 }, seq: [T(0), T(1), WP(34, 39, 64), T(5), T(7), WP(45, 15, 64), T(2), WP(42, 10, 64), T(3), WP(44, 10, 64), T(4), T(6)] },
  ];

  const passing = [];
  for (const c of candidates) {
    const res = runRoute(env, c.seq, c.opts, bfsCache, c.name);
    if (res.ok) {
      passing.push(res);
      console.log(`[PASS] ${c.name.padEnd(26)} ticks=${res.ticks} (${(res.ticks/60).toFixed(2)}s) delta=${res.ticks - BASELINE_TICKS} killed=${res.killed} score=${res.score} | ${res.segLog.join(' ')}`);
    } else {
      console.log(`[FAIL] ${c.name.padEnd(26)} failedAt=${JSON.stringify(res.failedAt)} ticks=${res.ticks} | ${res.segLog.join(' ')}`);
    }
  }

  if (passing.length === 0) { console.error('No passing candidates'); process.exit(1); }

  // Best by TICKS (primary speedrun metric), also report best by SCORE
  const bestByTicks = [...passing].sort((a, b) => a.ticks - b.ticks || b.score - a.score)[0];
  const bestByScore = [...passing].sort((a, b) => b.score - a.score || a.ticks - b.ticks)[0];
  const searchSec = Number(((Date.now() - t0) / 1000).toFixed(3));

  console.log(`\nBEST BY TICKS: ${bestByTicks.label} -> ${bestByTicks.ticks}t (${(bestByTicks.ticks/60).toFixed(2)}s), delta=${bestByTicks.ticks - BASELINE_TICKS}t, killed=${bestByTicks.killed}, score=${bestByTicks.score}`);
  console.log(`BEST BY SCORE: ${bestByScore.label} -> ${bestByScore.ticks}t (${(bestByScore.ticks/60).toFixed(2)}s), delta=${bestByScore.ticks - BASELINE_TICKS}t, killed=${bestByScore.killed}, score=${bestByScore.score}`);

  // Pick the winner that beats BOTH 1,626t AND 79,874 score if available; otherwise bestByTicks
  const beatsBoth = passing.filter(r => r.ticks < BASELINE_TICKS && r.score > BASELINE_SCORE);
  const winner = beatsBoth.length > 0
    ? [...beatsBoth].sort((a, b) => a.ticks - b.ticks || b.score - a.score)[0]
    : bestByTicks;

  const v1 = adapter.replayActions(winner.actions, 42);
  const v2 = adapter.replayActions(winner.actions, 42);
  if (v1.determinism_hash !== v2.determinism_hash) {
    throw new Error(`Non-deterministic replay! ${v1.determinism_hash} vs ${v2.determinism_hash}`);
  }
  console.log(`\nWINNER DOUBLE-RUN SHA-256 VERIFIED: ${v1.determinism_hash}`);
  console.log(`  label=${winner.label}, ticks=${v1.ticks} (${(v1.ticks/60).toFixed(2)}s), delta_vs_1626=${v1.ticks - BASELINE_TICKS}, collected=${v1.final_state.player.collected}/8, killed=${v1.final_state.player.killed}/8, deaths=${v1.final_state.deaths}, score=${v1.final_state.player.collected*10000 + v1.final_state.player.killed*500 - v1.ticks}`);

  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const runName = 'tas_speedrun_seed42';
  const replay = buildReplayObject(runName, 'tas_speedrun_beam', 42, winner.actions, v1, {
    policy_description: `Multi-route visit-order optimization + tick-exact wide physics beam search (winner=${winner.label}, 0-death hard constraint).`,
    route_name: winner.label,
    segment_log: winner.segLog,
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
      route_name: winner.label,
      segment_log: winner.segLog,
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
    best_by_ticks: { label: bestByTicks.label, ticks: bestByTicks.ticks, killed: bestByTicks.killed, score: bestByTicks.score, segLog: bestByTicks.segLog },
    best_by_score: { label: bestByScore.label, ticks: bestByScore.ticks, killed: bestByScore.killed, score: bestByScore.score, segLog: bestByScore.segLog },
    generated_at: VERIFIED_AT,
  };
  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(`Wrote ${path.relative(ROOT, outPath)} and summary.json`);
}

main();
