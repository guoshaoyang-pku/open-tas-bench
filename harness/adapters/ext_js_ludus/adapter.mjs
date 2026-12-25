import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import * as skLevels from "./engine/sokoban/levels.mjs";
import * as skUtils from "./engine/sokoban/solver-utils.mjs";
import * as skSolver from "./engine/sokoban/solver.mjs";

import * as fGen from "./engine/fifteen/generator.mjs";
import * as fRules from "./engine/fifteen/rules.mjs";
import * as fSolver from "./engine/fifteen/solver.mjs";

import * as lGen from "./engine/lights-out/generator.mjs";
import * as lRules from "./engine/lights-out/rules.mjs";

const GAME_ID = "ext_js_ludus";
const UPSTREAM_REPO = "https://github.com/zxj0302/Ludus";
const COMMIT_SHA = "7097dc68872b40615c3dd97f43f1e7cf77b6d3b2";
const LICENSE = "MIT";

function sha256(obj) {
  const s = typeof obj === "string" ? obj : JSON.stringify(obj);
  return "sha256:" + crypto.createHash("sha256").update(s).digest("hex");
}

function manhattan(a, b) {
  return Math.abs(a.row - b.row) + Math.abs(a.col - b.col);
}

// ── Sokoban ─────────────────────────────────────────────────────────────────
function sokobanHeuristic(state) {
  const goalSet = new Set(state.goals.map((g) => `${g.row},${g.col}`));
  let boxDist = 0;
  let minPlayerDist = Infinity;
  for (const b of state.boxes) {
    let best = Infinity;
    for (const g of state.goals) {
      const d = manhattan(b, g);
      if (d < best) best = d;
    }
    boxDist += best;
    if (!goalSet.has(`${b.row},${b.col}`)) {
      const pd = manhattan(state.player, b);
      if (pd < minPlayerDist) minPlayerDist = pd;
    }
  }
  if (!Number.isFinite(minPlayerDist)) minPlayerDist = 0;
  return boxDist * 10 + minPlayerDist;
}

function solveSokobanGreedy(initialState, maxMoves = 120) {
  let state = structuredClone(initialState);
  const visited = new Set([skUtils.stateHash(state)]);
  const moves = [];
  for (let step = 0; step < maxMoves; step++) {
    if (skUtils.isSolved(state)) break;
    const legal = skUtils.legalMoves(state);
    let bestMove = null;
    let bestScore = Infinity;
    for (const m of legal) {
      const next = skUtils.applyMove(state, m);
      if (skUtils.isDeadlock(next)) continue;
      const h = skUtils.stateHash(next);
      if (visited.has(h)) continue;
      const sc = sokobanHeuristic(next);
      if (sc < bestScore) {
        bestScore = sc;
        bestMove = m;
      }
    }
    if (!bestMove) break;
    state = skUtils.applyMove(state, bestMove);
    visited.add(skUtils.stateHash(state));
    moves.push(bestMove);
  }
  return { moves, finalState: state, solved: skUtils.isSolved(state), nodesExplored: moves.length };
}

function replaySokoban(initialState, moves) {
  let state = structuredClone(initialState);
  const actions = [];
  for (const m of moves) {
    state = skUtils.applyMove(state, m);
    actions.push(m.direction);
  }
  return { actions, finalState: state, solved: skUtils.isSolved(state) };
}

// ── Fifteen ─────────────────────────────────────────────────────────────────
function solveFifteenGreedy(initialState, maxMoves = 100) {
  let state = structuredClone(initialState);
  const visited = new Set([state.grid.join(",")]);
  const moves = [];
  for (let step = 0; step < maxMoves; step++) {
    if (fRules.isSolved(state)) break;
    const legal = fRules.legalMoves(state);
    let bestMove = null;
    let bestScore = Infinity;
    for (const m of legal) {
      const next = fRules.applyMove(state, m);
      const key = next.grid.join(",");
      if (visited.has(key)) continue;
      const sc = fSolver.manhattanDistance(next.grid);
      if (sc < bestScore) {
        bestScore = sc;
        bestMove = m;
      }
    }
    if (!bestMove) break;
    state = fRules.applyMove(state, bestMove);
    visited.add(state.grid.join(","));
    moves.push(bestMove);
  }
  return { moves, finalState: state, solved: fRules.isSolved(state), nodesExplored: moves.length };
}

function replayFifteen(initialState, moves) {
  let state = structuredClone(initialState);
  const actions = [];
  for (const m of moves) {
    const emptyIdx = fRules.findEmpty(state.grid);
    const tile = state.grid[m.tileIndex];
    state = fRules.applyMove(state, m);
    actions.push(`tile:${tile}@${m.tileIndex}->${emptyIdx}`);
  }
  return { actions, finalState: state, solved: fRules.isSolved(state) };
}

// ── Lights Out ──────────────────────────────────────────────────────────────
function countOn(grid) {
  let c = 0;
  for (const v of grid) c += v;
  return c;
}

function solveLightsOutGreedy(initialState, maxMoves = 25) {
  let state = structuredClone(initialState);
  const used = new Set();
  const moves = [];
  for (let step = 0; step < maxMoves; step++) {
    if (lRules.isSolved(state)) break;
    const legal = lRules.legalMoves(state);
    const curOn = countOn(state.grid);
    let bestMove = null;
    let bestOn = curOn;
    for (const m of legal) {
      const key = `${m.row},${m.col}`;
      if (used.has(key)) continue;
      const next = lRules.applyMove(state, m);
      const nextOn = countOn(next.grid);
      if (nextOn < bestOn) {
        bestOn = nextOn;
        bestMove = m;
      }
    }
    if (!bestMove) break;
    state = lRules.applyMove(state, bestMove);
    used.add(`${bestMove.row},${bestMove.col}`);
    moves.push(bestMove);
  }
  return { moves, finalState: state, solved: lRules.isSolved(state), nodesExplored: moves.length };
}

function replayLightsOut(initialState, moves) {
  let state = structuredClone(initialState);
  const actions = [];
  for (const m of moves) {
    state = lRules.applyMove(state, m);
    actions.push(`r${m.row}c${m.col}`);
  }
  return { actions, finalState: state, solved: lRules.isSolved(state) };
}

// ── Scenario Definitions ────────────────────────────────────────────────────
const SCENARIOS = [
  {
    game: "sokoban",
    level_id: "sokoban_level1",
    rng_seed: 1,
    makeState: () => skLevels.getLevel(0),
    agents: [
      {
        agent_id: "baseline_greedy",
        notes: "Deterministic greedy heuristic (box-to-goal + player-to-box Manhattan, deadlock/cycle avoidance, cap 120).",
        solve: (st) => solveSokobanGreedy(st, 120),
      },
      {
        agent_id: "tas_bfs_exact",
        notes: "Exact upstream solveSokobanBFS (BFS + deadlock pruning, provably shortest path).",
        solve: (st) => {
          const s = skSolver.solveSokobanBFS(st, 8000);
          return { moves: s.moves, solved: s.solvable, nodesExplored: s.stats.nodesExplored };
        },
      },
    ],
    replay: replaySokoban,
    canonicalState: (st) => ({ player: st.player, boxes: st.boxes }),
  },
  {
    game: "sokoban",
    level_id: "sokoban_level2",
    rng_seed: 2,
    makeState: () => skLevels.getLevel(1),
    agents: [
      {
        agent_id: "baseline_greedy",
        notes: "Deterministic greedy heuristic (box-to-goal + player-to-box Manhattan, deadlock/cycle avoidance, cap 120).",
        solve: (st) => solveSokobanGreedy(st, 120),
      },
      {
        agent_id: "tas_bfs_exact",
        notes: "Exact upstream solveSokobanBFS (BFS + deadlock pruning, provably shortest path).",
        solve: (st) => {
          const s = skSolver.solveSokobanBFS(st, 8000);
          return { moves: s.moves, solved: s.solvable, nodesExplored: s.stats.nodesExplored };
        },
      },
    ],
    replay: replaySokoban,
    canonicalState: (st) => ({ player: st.player, boxes: st.boxes }),
  },
  {
    game: "sokoban",
    level_id: "sokoban_level3",
    rng_seed: 3,
    makeState: () => skLevels.getLevel(2),
    agents: [
      {
        agent_id: "baseline_greedy",
        notes: "Deterministic greedy heuristic (box-to-goal + player-to-box Manhattan, deadlock/cycle avoidance, cap 120).",
        solve: (st) => solveSokobanGreedy(st, 120),
      },
      {
        agent_id: "tas_bfs_exact",
        notes: "Exact upstream solveSokobanBFS (BFS + deadlock pruning, provably shortest path).",
        solve: (st) => {
          const s = skSolver.solveSokobanBFS(st, 8000);
          return { moves: s.moves, solved: s.solvable, nodesExplored: s.stats.nodesExplored };
        },
      },
    ],
    replay: replaySokoban,
    canonicalState: (st) => ({ player: st.player, boxes: st.boxes }),
  },
  {
    game: "fifteen",
    level_id: "fifteen_d12",
    rng_seed: 42,
    makeState: () => fGen.generateFifteenLevel({ seed: 42, difficultyRange: [0, 33], gameParams: { scrambleDepth: 12 } }).initialState,
    agents: [
      {
        agent_id: "baseline_greedy",
        notes: "Deterministic greedy Manhattan-distance minimization with visited-state avoidance (cap 100).",
        solve: (st) => solveFifteenGreedy(st, 100),
      },
      {
        agent_id: "tas_astar_exact",
        notes: "Exact upstream solveFifteen (A* with admissible Manhattan distance heuristic).",
        solve: (st) => {
          const s = fSolver.solveFifteen(st);
          return { moves: s.moves, solved: s.solvable, nodesExplored: s.stats.nodesExplored };
        },
      },
    ],
    replay: replayFifteen,
    canonicalState: (st) => ({ grid: st.grid }),
  },
  {
    game: "fifteen",
    level_id: "fifteen_d18",
    rng_seed: 1337,
    makeState: () => fGen.generateFifteenLevel({ seed: 1337, difficultyRange: [34, 66], gameParams: { scrambleDepth: 18 } }).initialState,
    agents: [
      {
        agent_id: "baseline_greedy",
        notes: "Deterministic greedy Manhattan-distance minimization with visited-state avoidance (cap 100).",
        solve: (st) => solveFifteenGreedy(st, 100),
      },
      {
        agent_id: "tas_astar_exact",
        notes: "Exact upstream solveFifteen (A* with admissible Manhattan distance heuristic).",
        solve: (st) => {
          const s = fSolver.solveFifteen(st);
          return { moves: s.moves, solved: s.solvable, nodesExplored: s.stats.nodesExplored };
        },
      },
    ],
    replay: replayFifteen,
    canonicalState: (st) => ({ grid: st.grid }),
  },
  {
    game: "fifteen",
    level_id: "fifteen_d24",
    rng_seed: 2026,
    makeState: () => fGen.generateFifteenLevel({ seed: 2026, difficultyRange: [67, 100], gameParams: { scrambleDepth: 24 } }).initialState,
    agents: [
      {
        agent_id: "baseline_greedy",
        notes: "Deterministic greedy Manhattan-distance minimization with visited-state avoidance (cap 100).",
        solve: (st) => solveFifteenGreedy(st, 100),
      },
      {
        agent_id: "tas_astar_exact",
        notes: "Exact upstream solveFifteen (A* with admissible Manhattan distance heuristic).",
        solve: (st) => {
          const s = fSolver.solveFifteen(st);
          return { moves: s.moves, solved: s.solvable, nodesExplored: s.stats.nodesExplored };
        },
      },
    ],
    replay: replayFifteen,
    canonicalState: (st) => ({ grid: st.grid }),
  },
  {
    game: "lights_out",
    level_id: "lights_out_5x5_easy",
    rng_seed: 42,
    makeState: () => lGen.generateLightsOutLevel({ seed: 42, size: 5, difficultyRange: [0, 33] }).initialState,
    agents: [
      {
        agent_id: "baseline_greedy",
        notes: "Deterministic greedy single-click lit-count reduction without backtracking (cap 25).",
        solve: (st) => solveLightsOutGreedy(st, 25),
      },
      {
        agent_id: "tas_gf2_exact",
        notes: "Exact upstream solveLightsOut (GF(2) Gaussian elimination + minimum Hamming weight coset search).",
        solve: (st) => {
          const s = lRules.solveLightsOut(st);
          return { moves: s.moves, solved: s.solvable, nodesExplored: s.stats.nodesExplored };
        },
      },
    ],
    replay: replayLightsOut,
    canonicalState: (st) => ({ n: st.n, grid: st.grid }),
  },
  {
    game: "lights_out",
    level_id: "lights_out_5x5_medium",
    rng_seed: 1337,
    makeState: () => lGen.generateLightsOutLevel({ seed: 1337, size: 5, difficultyRange: [34, 66] }).initialState,
    agents: [
      {
        agent_id: "baseline_greedy",
        notes: "Deterministic greedy single-click lit-count reduction without backtracking (cap 25).",
        solve: (st) => solveLightsOutGreedy(st, 25),
      },
      {
        agent_id: "tas_gf2_exact",
        notes: "Exact upstream solveLightsOut (GF(2) Gaussian elimination + minimum Hamming weight coset search).",
        solve: (st) => {
          const s = lRules.solveLightsOut(st);
          return { moves: s.moves, solved: s.solvable, nodesExplored: s.stats.nodesExplored };
        },
      },
    ],
    replay: replayLightsOut,
    canonicalState: (st) => ({ n: st.n, grid: st.grid }),
  },
  {
    game: "lights_out",
    level_id: "lights_out_5x5_hard",
    rng_seed: 2026,
    makeState: () => lGen.generateLightsOutLevel({ seed: 2026, size: 5, difficultyRange: [67, 100] }).initialState,
    agents: [
      {
        agent_id: "baseline_greedy",
        notes: "Deterministic greedy single-click lit-count reduction without backtracking (cap 25).",
        solve: (st) => solveLightsOutGreedy(st, 25),
      },
      {
        agent_id: "tas_gf2_exact",
        notes: "Exact upstream solveLightsOut (GF(2) Gaussian elimination + minimum Hamming weight coset search).",
        solve: (st) => {
          const s = lRules.solveLightsOut(st);
          return { moves: s.moves, solved: s.solvable, nodesExplored: s.stats.nodesExplored };
        },
      },
    ],
    replay: replayLightsOut,
    canonicalState: (st) => ({ n: st.n, grid: st.grid }),
  },
];

function runOnce(scenario, agent) {
  const t0 = performance.now();
  const initialState = scenario.makeState();
  const sol = agent.solve(initialState);
  const rep = scenario.replay(initialState, sol.moves);
  const solveMs = Math.round(performance.now() - t0);
  const canonFinal = scenario.canonicalState(rep.finalState);
  const actionsSha = sha256(rep.actions);
  const stateSha = sha256(canonFinal);
  const detPayload = {
    game_id: GAME_ID,
    level_id: scenario.level_id,
    rng_seed: scenario.rng_seed,
    agent_id: agent.agent_id,
    actions: rep.actions,
    final_state: canonFinal,
    frames_or_moves: rep.actions.length,
    solved: rep.solved,
  };
  return {
    actions: rep.actions,
    solved: rep.solved,
    frames_or_moves: rep.actions.length,
    final_score: rep.actions.length,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
    determinism_hash: sha256(detPayload),
    solve_ms: solveMs,
    nodes_explored: sol.nodesExplored ?? 0,
  };
}

const outRunsDir = process.env.OUT_RUNS_DIR || "/dev/shm/ludus_work/runs";
fs.mkdirSync(outRunsDir, { recursive: true });

const results = [];
let allMatch = true;
const now = new Date().toISOString();

for (const sc of SCENARIOS) {
  for (const ag of sc.agents) {
    const r1 = runOnce(sc, ag);
    const r2 = runOnce(sc, ag);
    const match =
      r1.determinism_hash === r2.determinism_hash &&
      r1.actions_sha256 === r2.actions_sha256 &&
      r1.state_sha256 === r2.state_sha256 &&
      r1.solved === r2.solved &&
      r1.frames_or_moves === r2.frames_or_moves;
    if (!match) {
      allMatch = false;
      throw new Error(`Determinism mismatch for ${sc.level_id} / ${ag.agent_id}`);
    }
    const fname = `${GAME_ID}_${ag.agent_id}_${sc.level_id}_seed${sc.rng_seed}.json`;
    const record = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: sc.level_id,
      rng_seed: sc.rng_seed,
      tick_rate_hz: 0,
      actions: r1.actions,
      final_score: r1.final_score,
      frames_or_moves: r1.frames_or_moves,
      metric_label: "moves",
      higher_is_better: false,
      determinism_hash: r1.determinism_hash,
      agent_id: ag.agent_id,
      verified_at: now,
      verified_double_run: true,
      solved: r1.solved,
      notes: ag.notes,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        license: LICENSE,
        game: sc.game,
        solved: r1.solved,
        nodes_explored: r1.nodes_explored,
        solve_ms: r1.solve_ms,
        actions_sha256: r1.actions_sha256,
        state_sha256: r1.state_sha256,
        double_run_match: match,
      },
    };
    fs.writeFileSync(path.join(outRunsDir, fname), JSON.stringify(record, null, 2) + "\n");
    results.push({
      file: fname,
      game: sc.game,
      level_id: sc.level_id,
      rng_seed: sc.rng_seed,
      agent_id: ag.agent_id,
      solved: r1.solved,
      moves: r1.frames_or_moves,
      nodes_explored: r1.nodes_explored,
      solve_ms: r1.solve_ms,
      determinism_hash: r1.determinism_hash,
      actions_sha256: r1.actions_sha256,
      state_sha256: r1.state_sha256,
      double_run_match: match,
    });
    console.log(
      `${sc.level_id.padEnd(22)} ${ag.agent_id.padEnd(18)} solved=${String(r1.solved).padEnd(5)} moves=${String(r1.frames_or_moves).padEnd(4)} nodes=${String(r1.nodes_explored).padEnd(5)} ms=${String(r1.solve_ms).padEnd(4)} match=${match}`
    );
  }
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  license: LICENSE,
  generated_at: now,
  games_adapted: ["sokoban", "fifteen", "lights_out"],
  games_excluded: ["snake (not present in upstream, strictly excluded per curation rule)"],
  total_runs: results.length,
  solved_runs: results.filter((r) => r.solved).length,
  all_double_run_match: allMatch,
  runs: results,
};

fs.writeFileSync("/dev/shm/ludus_work/adapter/summary.json", JSON.stringify(summary, null, 2) + "\n");
console.log(`\nDONE: ${results.length} runs, ${summary.solved_runs}/${results.length} solved, all_double_run_match=${allMatch}`);
