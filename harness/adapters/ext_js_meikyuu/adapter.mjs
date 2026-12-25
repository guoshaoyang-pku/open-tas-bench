import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const repoRoot = process.argv[2];
const outRunsDir = process.argv[3];
const outSummaryPath = process.argv[4];
if (!repoRoot || !outRunsDir || !outSummaryPath) {
  console.error("Usage: node --experimental-strip-types adapter.mjs <repoRoot> <outRunsDir> <outSummaryPath>");
  process.exit(1);
}

const M = await import(path.join(repoRoot, "src/index.ts"));
const S = await import(path.join(repoRoot, "src/solid-entry.ts"));
const L = await import(path.join(repoRoot, "src/levels.ts"));
const SL = await import(path.join(repoRoot, "src/levels-solid.ts"));
const SS = await import(path.join(repoRoot, "src/levels-solid-shapes.ts"));

const COMMIT_SHA = "f8d26f545b07b25d4fc3bff07c46b4e0dfbb40e5";
const UPSTREAM_REPO = "johnmorrisdotca/meikyuu";
const LICENSE = "MIT";

function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function stableJson(obj) {
  return JSON.stringify(obj);
}

// ---------- Graph Shortest Path & Held-Karp Exact Key Tour ----------

function bfsFrom(links, src) {
  const n = links.length;
  const dist = new Int32Array(n).fill(-1);
  const prev = new Int32Array(n).fill(-1);
  const q = new Int32Array(n);
  let head = 0;
  let tail = 0;
  dist[src] = 0;
  q[tail++] = src;
  while (head < tail) {
    const u = q[head++];
    const d = dist[u] + 1;
    const nbrs = links[u];
    for (let i = 0; i < nbrs.length; i++) {
      const v = nbrs[i];
      if (dist[v] === -1) {
        dist[v] = d;
        prev[v] = u;
        q[tail++] = v;
      }
    }
  }
  return { dist, prev };
}

function reconstructPath(prev, src, dst) {
  const p = [];
  for (let cur = dst; cur !== -1; cur = prev[cur]) {
    p.push(cur);
    if (cur === src) break;
  }
  p.reverse();
  if (p[0] !== src) throw new Error(`No path from ${src} to ${dst}`);
  return p;
}

function exactOptimalMazeWalk(maze) {
  const { links, start, goal, keys } = maze;
  const k = keys.length;
  if (k === 0) {
    const { prev } = bfsFrom(links, start);
    return reconstructPath(prev, start, goal);
  }
  const nodes = [...keys, start, goal];
  const m = nodes.length;
  const bfsResults = nodes.map((u) => bfsFrom(links, u));
  const distMat = Array.from({ length: m }, (_, i) =>
    Array.from({ length: m }, (_, j) => bfsResults[i].dist[nodes[j]]),
  );

  const fullMask = (1 << k) - 1;
  const INF = 1e9;
  const dp = Array.from({ length: 1 << k }, () => new Int32Array(k).fill(INF));
  const parent = Array.from({ length: 1 << k }, () => new Int32Array(k).fill(-1));

  const startIdx = k;
  const goalIdx = k + 1;
  for (let i = 0; i < k; i++) {
    dp[1 << i][i] = distMat[startIdx][i];
  }
  for (let mask = 1; mask <= fullMask; mask++) {
    for (let u = 0; u < k; u++) {
      if (!(mask & (1 << u))) continue;
      const du = dp[mask][u];
      if (du >= INF) continue;
      for (let v = 0; v < k; v++) {
        if (mask & (1 << v)) continue;
        const nmask = mask | (1 << v);
        const nd = du + distMat[u][v];
        if (nd < dp[nmask][v]) {
          dp[nmask][v] = nd;
          parent[nmask][v] = u;
        }
      }
    }
  }
  let bestLast = -1;
  let bestTotal = INF;
  for (let u = 0; u < k; u++) {
    const total = dp[fullMask][u] + distMat[u][goalIdx];
    if (total < bestTotal) {
      bestTotal = total;
      bestLast = u;
    }
  }
  const order = [];
  let curMask = fullMask;
  let curU = bestLast;
  while (curU !== -1) {
    order.push(curU);
    const p = parent[curMask][curU];
    curMask ^= 1 << curU;
    curU = p;
  }
  order.reverse();

  const walk = [start];
  let prevIdx = startIdx;
  for (const nextIdx of order) {
    const seg = reconstructPath(bfsResults[prevIdx].prev, nodes[prevIdx], nodes[nextIdx]);
    for (let i = 1; i < seg.length; i++) walk.push(seg[i]);
    prevIdx = nextIdx;
  }
  const tailSeg = reconstructPath(bfsResults[prevIdx].prev, nodes[prevIdx], nodes[goalIdx]);
  for (let i = 1; i < tailSeg.length; i++) walk.push(tailSeg[i]);
  return walk;
}

function baselineDfsMazeWalk(maze) {
  const { links, start, goal, keys } = maze;
  const keySet = new Set(keys);
  const collected = new Set();
  const visited = new Uint8Array(links.length);
  const stack = [start];
  visited[start] = 1;
  if (keySet.has(start)) collected.add(start);
  const walk = [start];

  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    if (cur === goal && collected.size === keySet.size) break;
    const nbrs = links[cur];
    let next = -1;
    for (let i = 0; i < nbrs.length; i++) {
      if (!visited[nbrs[i]]) {
        next = nbrs[i];
        break;
      }
    }
    if (next !== -1) {
      visited[next] = 1;
      stack.push(next);
      walk.push(next);
      if (keySet.has(next)) collected.add(next);
    } else {
      stack.pop();
      if (stack.length > 0) walk.push(stack[stack.length - 1]);
    }
  }
  // If DFS exhausted unvisited cells after already visiting/popping goal before keys were done,
  // walk deterministically via BFS from current position to goal.
  const lastCell = walk[walk.length - 1];
  if (lastCell !== goal) {
    const { prev } = bfsFrom(links, lastCell);
    const tail = reconstructPath(prev, lastCell, goal);
    for (let i = 1; i < tail.length; i++) walk.push(tail[i]);
  }
  return walk;
}

function executeMazeWalk(maze, walk) {
  let game = M.newMazeGame(maze);
  const actions = [];
  if (walk.length === 0) throw new Error("Empty walk");
  game = M.pressMaze(game, walk[0]);
  actions.push({ type: "press", cell: walk[0] });
  for (let i = 1; i < walk.length; i++) {
    const c = walk[i];
    game = M.dragMaze(game, c);
    actions.push({ type: "drag", cell: c });
  }
  game = M.liftMaze(game);
  actions.push({ type: "lift" });
  return { game, actions };
}

function replayMazeActions(maze, actions) {
  let game = M.newMazeGame(maze);
  for (const a of actions) {
    if (a.type === "press") game = M.pressMaze(game, a.cell);
    else if (a.type === "drag") game = M.dragMaze(game, a.cell);
    else if (a.type === "lift") game = M.liftMaze(game);
    else throw new Error("Unknown maze action: " + a.type);
  }
  return game;
}

function mazeStateCanonical(game) {
  return {
    solved: game.solved,
    head: M.headOf(game),
    path_len: game.path.length,
    path_sha256: sha256(stableJson(game.path)),
    collected: [...game.collected],
    strokes: game.strokes,
  };
}

// ---------- Arrow Puzzle Solvers ----------

function solveArrowsBaseline(board, unlocked = false) {
  let game = M.newArrowGame(board);
  if (unlocked) game = M.unlockArrows(game);
  const actions = [];
  while (game.status === "playing") {
    let pick = -1;
    for (let id = 0; id < game.present.length; id++) {
      if (M.isFree(game, id)) {
        pick = id;
        break;
      }
    }
    if (pick === -1) break;
    const res = M.tapArrow(game, pick);
    game = res.game;
    actions.push({ type: "tap_arrow", id: pick, result: res.result });
  }
  return { game, actions };
}

function solveArrowsTas(board, unlocked = false) {
  let game = M.newArrowGame(board);
  if (unlocked) game = M.unlockArrows(game);
  const actions = [];
  while (game.status === "playing") {
    const id = M.hintArrow(game);
    if (id === null) break;
    const res = M.tapArrow(game, id);
    game = res.game;
    actions.push({ type: "tap_arrow", id, result: res.result });
  }
  return { game, actions };
}

function replayArrowActions(board, actions) {
  let game = M.newArrowGame(board);
  for (const a of actions) {
    if (a.type === "unlock_arrows") game = M.unlockArrows(game);
    else if (a.type === "tap_arrow") game = M.tapArrow(game, a.id).game;
    else throw new Error("Unknown arrow action: " + a.type);
  }
  return game;
}

function arrowStateCanonical(game) {
  return {
    status: game.status,
    left: M.arrowsLeft(game),
    hearts: game.hearts,
    mistakes: game.mistakes,
    unlocked: game.unlocked,
    taken_len: game.taken.length,
    taken_sha256: sha256(stableJson(game.taken)),
  };
}

function computeUnblockScore(board, actions) {
  const blockers = M.blockersOf(board);
  const present = board.arrows.map(() => true);
  let blockedSum = 0;
  for (const a of actions) {
    if (a.type !== "tap_arrow") continue;
    present[a.id] = false;
    for (let i = 0; i < present.length; i++) {
      if (!present[i]) continue;
      if (blockers[i].some((b) => present[b])) blockedSum++;
    }
  }
  return blockedSum;
}

// ---------- Curated 8 Official Levels ----------

function findMazeByCode(code) {
  const lv = L.MEIKYUU_MAZE_LEVELS.find((x) => x.code === code);
  if (!lv) throw new Error("Maze level not found: " + code);
  return lv;
}
function findArrowByCode(code) {
  const lv = L.MEIKYUU_ARROW_LEVELS.find((x) => x.code === code);
  if (!lv) throw new Error("Arrow level not found: " + code);
  return lv;
}
function findMixedByCode(code) {
  const lv = L.MEIKYUU_MIXED_LEVELS.find((x) => x.code === code);
  if (!lv) throw new Error("Mixed level not found: " + code);
  return lv;
}
function findSolidByCode(kind, size, code) {
  const fromDice = SL.solidLevelsOf(kind, size).find((x) => x.code === code);
  if (fromDice) return fromDice;
  const fromShapes = SS.solidLevelsOf(kind, size).find((x) => x.code === code);
  if (fromShapes) return fromShapes;
  throw new Error(`Solid level not found: ${kind} ${size} ${code}`);
}

const curatedSpecs = [
  { id: "maze_hex_med", kind: "maze", level: findMazeByCode("hex:15x11:hunt:centre-out:6790") },
  { id: "maze_circle_med", kind: "maze", level: findMazeByCode("circle:8:kruskal:centre-out:28873") },
  { id: "maze_square_large", kind: "maze", level: findMazeByCode("square:49x31:kruskal:centre-out:30595") },
  { id: "maze_keys_hard", kind: "maze", level: findMazeByCode("hex:46x83:kruskal:keys-5:47008") },
  { id: "arrows_diamond_med", kind: "arrows", level: findArrowByCode("diamond:14:6:2830") },
  { id: "mixed_ring_hard", kind: "mixed", level: findMixedByCode("ring:30:9:1276:4|square:22x22:prim:to-goal:1426") },
  { id: "solid_icosahedron_large", kind: "solid", level: findSolidByCode("icosahedron", "large", "icosahedron:6:hunt:3434934144") },
  { id: "solid_torus_med", kind: "solid", level: findSolidByCode("torus", "medium", "torus:10:wilson:3010953223") },
];

// ---------- Runner & Double-Run Verifier ----------

function runAndVerifyMaze(spec, policy, isSolid) {
  const t0 = performance.now();
  const build = () => (isSolid ? S.buildSolidMaze(spec.level.recipe) : M.buildMaze(spec.level.recipe));
  const solve = (maze) => (policy === "tas" ? exactOptimalMazeWalk(maze) : baselineDfsMazeWalk(maze));

  const m1 = build();
  const w1 = solve(m1);
  const r1 = executeMazeWalk(m1, w1);
  const s1 = mazeStateCanonical(r1.game);
  const ah1 = sha256(stableJson(r1.actions));
  const sh1 = sha256(stableJson(s1));

  const m2 = build();
  const w2 = solve(m2);
  const r2 = executeMazeWalk(m2, w2);
  const s2 = mazeStateCanonical(r2.game);
  const ah2 = sha256(stableJson(r2.actions));
  const sh2 = sha256(stableJson(s2));

  const m3 = build();
  const rg = replayMazeActions(m3, r1.actions);
  const sr = mazeStateCanonical(rg);
  const shr = sha256(stableJson(sr));

  const verified = r1.game.solved === true && ah1 === ah2 && sh1 === sh2 && sh1 === shr;
  if (!verified) throw new Error(`Double-run verification FAILED for ${spec.id} (${policy})`);

  const elapsedMs = Math.round(performance.now() - t0);
  const seed = spec.level.recipe.seed;
  const detHash = sha256(stableJson({ game_id: "ext_js_meikyuu", code: spec.level.code, policy, actions_sha256: ah1, state_sha256: sh1 }));
  const agentId =
    policy === "baseline"
      ? "baseline_dfs_explorer"
      : spec.level.recipe.keys
        ? "tas_exact_held_karp_keys"
        : "tas_exact_optimal_bfs";

  const cellSteps = w1.length - 1;
  return {
    schema_version: "1.0",
    game_id: "ext_js_meikyuu",
    commit_sha: COMMIT_SHA,
    level_id: `${spec.id}_${policy}`,
    rng_seed: seed,
    tick_rate_hz: 0,
    actions: r1.actions,
    final_score: cellSteps,
    frames_or_moves: r1.actions.length,
    metric_label: "total_cell_steps (edges traversed to solve; lower is better)",
    higher_is_better: false,
    determinism_hash: detHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `meikyuu ${spec.kind} level ${spec.level.code} (${policy}). Double-run & upstream replay verified on pro5kvrdma2.`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_version: M.VERSION,
      license: LICENSE,
      level_kind: spec.kind,
      level_code: spec.level.code,
      level_number: spec.level.number,
      level_rating: spec.level.rating,
      level_effort: spec.level.effort,
      cells: spec.level.cells,
      keys_count: m1.keys.length,
      policy,
      solved: r1.game.solved,
      path_len_final: r1.game.path.length,
      cell_steps: cellSteps,
      optimal_solution_len_direct: (isSolid ? S.solidSolutionOf(m1) : M.solutionOf(m1)).length - 1,
      actions_sha256: ah1,
      state_sha256: sh1,
      double_run_elapsed_ms: elapsedMs,
    },
  };
}

function runAndVerifyArrows(spec, policy) {
  const t0 = performance.now();
  const build = () => M.makeArrows(spec.level.recipe);
  const solve = (board) => (policy === "tas" ? solveArrowsTas(board, false) : solveArrowsBaseline(board, false));

  const b1 = build();
  const r1 = solve(b1);
  const s1 = arrowStateCanonical(r1.game);
  const ah1 = sha256(stableJson(r1.actions));
  const sh1 = sha256(stableJson(s1));

  const b2 = build();
  const r2 = solve(b2);
  const s2 = arrowStateCanonical(r2.game);
  const ah2 = sha256(stableJson(r2.actions));
  const sh2 = sha256(stableJson(s2));

  const b3 = build();
  const rg = replayArrowActions(b3, r1.actions);
  const sr = arrowStateCanonical(rg);
  const shr = sha256(stableJson(sr));

  const verified = r1.game.status === "cleared" && ah1 === ah2 && sh1 === sh2 && sh1 === shr;
  if (!verified) throw new Error(`Double-run verification FAILED for ${spec.id} (${policy})`);

  const blockedSum = computeUnblockScore(b1, r1.actions);
  const elapsedMs = Math.round(performance.now() - t0);
  const detHash = sha256(stableJson({ game_id: "ext_js_meikyuu", code: spec.level.code, policy, actions_sha256: ah1, state_sha256: sh1 }));
  return {
    schema_version: "1.0",
    game_id: "ext_js_meikyuu",
    commit_sha: COMMIT_SHA,
    level_id: `${spec.id}_${policy}`,
    rng_seed: spec.level.recipe.seed,
    tick_rate_hz: 0,
    actions: r1.actions,
    final_score: blockedSum,
    frames_or_moves: r1.actions.length,
    metric_label: "cumulative_blocked_arrow_steps (lower clears bottlenecks faster; 0 mistakes)",
    higher_is_better: false,
    determinism_hash: detHash,
    agent_id: policy === "baseline" ? "baseline_lowest_id_free_tap" : "tas_max_unlock_hint_peel",
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `meikyuu arrows level ${spec.level.code} (${policy}). Double-run & upstream replay verified on pro5kvrdma2.`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_version: M.VERSION,
      license: LICENSE,
      level_kind: "arrows",
      level_code: spec.level.code,
      level_number: spec.level.number,
      level_rating: spec.level.rating,
      level_effort: spec.level.effort,
      arrow_count: b1.arrows.length,
      policy,
      solved: r1.game.status === "cleared",
      mistakes: r1.game.mistakes,
      hearts_left: r1.game.hearts,
      total_taps: r1.actions.length,
      cumulative_blocked_arrow_steps: blockedSum,
      actions_sha256: ah1,
      state_sha256: sh1,
      double_run_elapsed_ms: elapsedMs,
    },
  };
}

function runAndVerifyMixed(spec, policy) {
  const t0 = performance.now();
  const build = () => M.buildMixed(spec.level.recipe);

  const solveOnce = () => {
    const board = build();
    const arrowRes1 = policy === "tas" ? solveArrowsTas(board.arrows, false) : solveArrowsBaseline(board.arrows, false);
    const mazeWalk = policy === "tas" ? exactOptimalMazeWalk(board.maze) : baselineDfsMazeWalk(board.maze);
    const mazeRes = executeMazeWalk(board.maze, mazeWalk);
    if (!mazeRes.game.solved) throw new Error("Mixed maze phase not solved");
    let ag = M.unlockArrows(arrowRes1.game);
    const actions2 = [{ type: "unlock_arrows" }];
    while (ag.status === "playing") {
      let id = -1;
      if (policy === "tas") {
        const h = M.hintArrow(ag);
        id = h === null ? -1 : h;
      } else {
        for (let i = 0; i < ag.present.length; i++) {
          if (M.isFree(ag, i)) {
            id = i;
            break;
          }
        }
      }
      if (id === -1) break;
      const res = M.tapArrow(ag, id);
      ag = res.game;
      actions2.push({ type: "tap_arrow", id, result: res.result });
    }
    const allActions = [
      ...arrowRes1.actions,
      ...mazeRes.actions.map((a) => ({ ...a, phase: "maze" })),
      ...actions2,
    ];
    const arrowActionsOnly = [...arrowRes1.actions, ...actions2];
    const state = {
      maze: mazeStateCanonical(mazeRes.game),
      arrows: arrowStateCanonical(ag),
    };
    const totalCost = arrowActionsOnly.filter((a) => a.type === "tap_arrow").length + (mazeWalk.length - 1);
    return {
      board,
      mazeWalkLen: mazeWalk.length - 1,
      arrowTaps: arrowActionsOnly.filter((a) => a.type === "tap_arrow").length,
      mistakes: ag.mistakes,
      heartsLeft: ag.hearts,
      solved: mazeRes.game.solved && ag.status === "cleared",
      blockedSum: computeUnblockScore(board.arrows, arrowActionsOnly),
      actions: allActions,
      state,
      totalCost,
    };
  };

  const r1 = solveOnce();
  const r2 = solveOnce();
  const ah1 = sha256(stableJson(r1.actions));
  const sh1 = sha256(stableJson(r1.state));
  const ah2 = sha256(stableJson(r2.actions));
  const sh2 = sha256(stableJson(r2.state));

  const rb = build();
  const mazeActs = r1.actions.filter((a) => a.phase === "maze").map(({ phase, ...rest }) => rest);
  const arrowActs = r1.actions.filter((a) => a.phase !== "maze");
  const rm = replayMazeActions(rb.maze, mazeActs);
  const ra = replayArrowActions(rb.arrows, arrowActs);
  const sr = { maze: mazeStateCanonical(rm), arrows: arrowStateCanonical(ra) };
  const shr = sha256(stableJson(sr));

  const verified = r1.solved && ah1 === ah2 && sh1 === sh2 && sh1 === shr;
  if (!verified) throw new Error(`Double-run verification FAILED for ${spec.id} (${policy})`);

  const elapsedMs = Math.round(performance.now() - t0);
  const detHash = sha256(stableJson({ game_id: "ext_js_meikyuu", code: spec.level.code, policy, actions_sha256: ah1, state_sha256: sh1 }));
  return {
    schema_version: "1.0",
    game_id: "ext_js_meikyuu",
    commit_sha: COMMIT_SHA,
    level_id: `${spec.id}_${policy}`,
    rng_seed: spec.level.recipe.maze.seed,
    tick_rate_hz: 0,
    actions: r1.actions,
    final_score: r1.totalCost,
    frames_or_moves: r1.actions.length,
    metric_label: "total_maze_steps_plus_arrow_taps (lower is better; 0 mistakes)",
    higher_is_better: false,
    determinism_hash: detHash,
    agent_id: policy === "baseline" ? "baseline_dfs_plus_lowest_id_tap" : "tas_exact_bfs_plus_max_unlock_peel",
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `meikyuu mixed level ${spec.level.code} (${policy}). Double-run & upstream replay verified on pro5kvrdma2.`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_version: M.VERSION,
      license: LICENSE,
      level_kind: "mixed",
      level_code: spec.level.code,
      level_number: spec.level.number,
      level_rating: spec.level.rating,
      level_effort: spec.level.effort,
      arrow_count: r1.board.arrows.arrows.length,
      locked_arrows: r1.board.arrows.locked.filter(Boolean).length,
      maze_cell_steps: r1.mazeWalkLen,
      arrow_taps: r1.arrowTaps,
      cumulative_blocked_arrow_steps: r1.blockedSum,
      mistakes: r1.mistakes,
      hearts_left: r1.heartsLeft,
      policy,
      solved: r1.solved,
      actions_sha256: ah1,
      state_sha256: sh1,
      double_run_elapsed_ms: elapsedMs,
    },
  };
}

fs.mkdirSync(outRunsDir, { recursive: true });
const summaryRuns = [];

for (const spec of curatedSpecs) {
  for (const policy of ["baseline", "tas"]) {
    let rec;
    if (spec.kind === "maze") rec = runAndVerifyMaze(spec, policy, false);
    else if (spec.kind === "solid") rec = runAndVerifyMaze(spec, policy, true);
    else if (spec.kind === "arrows") rec = runAndVerifyArrows(spec, policy);
    else if (spec.kind === "mixed") rec = runAndVerifyMixed(spec, policy);
    const filename = `ext_js_meikyuu_${spec.id}_${policy}.json`;
    fs.writeFileSync(path.join(outRunsDir, filename), JSON.stringify(rec, null, 2) + "\n");
    summaryRuns.push({
      file: filename,
      level_id: rec.level_id,
      kind: spec.kind,
      code: spec.level.code,
      rating: spec.level.rating,
      policy,
      agent_id: rec.agent_id,
      solved: rec.extra.solved,
      final_score: rec.final_score,
      frames_or_moves: rec.frames_or_moves,
      metric_label: rec.metric_label,
      determinism_hash: rec.determinism_hash,
      actions_sha256: rec.extra.actions_sha256,
      state_sha256: rec.extra.state_sha256,
      verified_double_run: rec.verified_double_run,
      elapsed_ms: rec.extra.double_run_elapsed_ms,
    });
    console.log(
      `[OK] ${filename} score=${rec.final_score} moves=${rec.frames_or_moves} solved=${rec.extra.solved} ms=${rec.extra.double_run_elapsed_ms}`,
    );
  }
}

fs.writeFileSync(
  outSummaryPath,
  JSON.stringify(
    {
      game_id: "ext_js_meikyuu",
      upstream_repo: UPSTREAM_REPO,
      upstream_version: M.VERSION,
      commit_sha: COMMIT_SHA,
      license: LICENSE,
      node_version: process.version,
      curated_levels: curatedSpecs.length,
      total_runs: summaryRuns.length,
      runs: summaryRuns,
    },
    null,
    2,
  ) + "\n",
);
console.log("DONE:", summaryRuns.length, "runs written to", outRunsDir);
