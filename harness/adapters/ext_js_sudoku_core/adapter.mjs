import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  generate,
  solve,
  isUniqueSolution,
  getUniqueSolution,
} from "./upstream/sudoku-core.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const GAME_ID = "ext_js_sudoku_core";
export const COMMIT_SHA = "7fe225d076f2fa8c5b019362aa7e91e318d114fe";
export const UPSTREAM_REPO = "komeilmehranfar/sudoku-core";
export const UPSTREAM_VERSION = "4.1.1";
export const LICENSE = "MIT";
export const METRIC_LABEL =
  "cells_placed_of_empty (clear_bonus=+1000, +1_per_valid_placement)";

export const CASES = [
  { level: "l6", difficulty: "L6", label: "hard", seed: 42 },
  { level: "l6", difficulty: "L6", label: "hard", seed: 99 },
  { level: "l7", difficulty: "L7", label: "expert", seed: 42 },
  { level: "l7", difficulty: "L7", label: "expert", seed: 99 },
  { level: "l8", difficulty: "L8", label: "master", seed: 42 },
  { level: "l8", difficulty: "L8", label: "master", seed: 99 },
];

function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function boardToString(board) {
  return board.map((v) => (v === null ? "." : String(v))).join("");
}

function getCandidates(board, idx) {
  if (board[idx] !== null) return [];
  const r = Math.floor(idx / 9);
  const c = idx % 9;
  const br = Math.floor(r / 3) * 3;
  const bc = Math.floor(c / 3) * 3;
  const used = new Uint8Array(10);
  for (let i = 0; i < 9; i++) {
    const rv = board[r * 9 + i];
    const cv = board[i * 9 + c];
    const bv = board[(br + Math.floor(i / 3)) * 9 + (bc + (i % 3))];
    if (rv !== null) used[rv] = 1;
    if (cv !== null) used[cv] = 1;
    if (bv !== null) used[bv] = 1;
  }
  const cands = [];
  for (let d = 1; d <= 9; d++) {
    if (!used[d]) cands.push(d);
  }
  return cands;
}

function isPlacementLegal(board, idx, val) {
  if (idx < 0 || idx >= 81 || board[idx] !== null) return false;
  if (!Number.isInteger(val) || val < 1 || val > 9) return false;
  const r = Math.floor(idx / 9);
  const c = idx % 9;
  const br = Math.floor(r / 3) * 3;
  const bc = Math.floor(c / 3) * 3;
  for (let i = 0; i < 9; i++) {
    if (board[r * 9 + i] === val) return false;
    if (board[i * 9 + c] === val) return false;
    if (board[(br + Math.floor(i / 3)) * 9 + (bc + (i % 3))] === val)
      return false;
  }
  return true;
}

function isBoardValidComplete(board, givens) {
  if (!Array.isArray(board) || board.length !== 81) return false;
  for (let i = 0; i < 81; i++) {
    const v = board[i];
    if (!Number.isInteger(v) || v < 1 || v > 9) return false;
    if (givens && givens[i] !== null && givens[i] !== v) return false;
  }
  for (let r = 0; r < 9; r++) {
    let mask = 0;
    for (let c = 0; c < 9; c++) mask |= 1 << board[r * 9 + c];
    if (mask !== 0x3fe) return false;
  }
  for (let c = 0; c < 9; c++) {
    let mask = 0;
    for (let r = 0; r < 9; r++) mask |= 1 << board[r * 9 + c];
    if (mask !== 0x3fe) return false;
  }
  for (let b = 0; b < 9; b++) {
    const br = Math.floor(b / 3) * 3;
    const bc = (b % 3) * 3;
    let mask = 0;
    for (let i = 0; i < 9; i++) {
      mask |= 1 << board[(br + Math.floor(i / 3)) * 9 + (bc + (i % 3))];
    }
    if (mask !== 0x3fe) return false;
  }
  return true;
}

function runBaselineGreedySingles(initialBoard) {
  const board = initialBoard.slice();
  const actions = [];
  let stalledReason = null;

  while (true) {
    let placed = false;

    // 1. Naked singles in deterministic row-major order
    for (let idx = 0; idx < 81; idx++) {
      if (board[idx] !== null) continue;
      const cands = getCandidates(board, idx);
      if (cands.length === 0) {
        stalledReason = "contradiction_empty_candidates";
        return { actions, board, stalledReason };
      }
      if (cands.length === 1) {
        const val = cands[0];
        board[idx] = val;
        actions.push({
          i: actions.length,
          cell: idx,
          r: Math.floor(idx / 9),
          c: idx % 9,
          value: val,
          strategy: "Naked Single",
        });
        placed = true;
        break;
      }
    }
    if (placed) continue;

    // 2. Hidden singles across rows, cols, boxes
    const houses = [];
    for (let r = 0; r < 9; r++) {
      houses.push(Array.from({ length: 9 }, (_, c) => r * 9 + c));
    }
    for (let c = 0; c < 9; c++) {
      houses.push(Array.from({ length: 9 }, (_, r) => r * 9 + c));
    }
    for (let b = 0; b < 9; b++) {
      const br = Math.floor(b / 3) * 3;
      const bc = (b % 3) * 3;
      houses.push(
        Array.from(
          { length: 9 },
          (_, i) => (br + Math.floor(i / 3)) * 9 + (bc + (i % 3)),
        ),
      );
    }

    outer: for (const house of houses) {
      for (let d = 1; d <= 9; d++) {
        let count = 0;
        let lastIdx = -1;
        for (const idx of house) {
          if (board[idx] === d) {
            count = -1;
            break;
          }
          if (board[idx] === null && getCandidates(board, idx).includes(d)) {
            count++;
            lastIdx = idx;
          }
        }
        if (count === 1) {
          board[lastIdx] = d;
          actions.push({
            i: actions.length,
            cell: lastIdx,
            r: Math.floor(lastIdx / 9),
            c: lastIdx % 9,
            value: d,
            strategy: "Hidden Single",
          });
          placed = true;
          break outer;
        }
      }
    }

    if (!placed) {
      if (board.some((v) => v === null)) {
        stalledReason = "stalled_no_naked_or_hidden_singles";
      }
      break;
    }
  }

  return { actions, board, stalledReason };
}

function runTasHumanLogicOptimal(initialBoard) {
  const result = solve(initialBoard);
  if (!result.solved || !result.steps || !result.board) {
    return {
      actions: [],
      board: initialBoard.slice(),
      stalledReason: result.errorCode || "SOLVER_FAILED",
      analysis: result.analysis || null,
      eliminationSteps: 0,
      totalLogicSteps: 0,
    };
  }

  const actions = [];
  let eliminationSteps = 0;
  for (const step of result.steps) {
    if (step.type === "elimination") {
      eliminationSteps++;
      continue;
    }
    if (step.type === "value") {
      for (const u of step.updates) {
        if (typeof u.filledValue === "number") {
          actions.push({
            i: actions.length,
            cell: u.index,
            r: Math.floor(u.index / 9),
            c: u.index % 9,
            value: u.filledValue,
            strategy: step.strategy,
          });
        }
      }
    }
  }

  return {
    actions,
    board: result.board,
    stalledReason: null,
    analysis: result.analysis || null,
    eliminationSteps,
    totalLogicSteps: result.steps.length,
  };
}

function replayAndVerify(initialBoard, actions, expectedSolution) {
  const board = initialBoard.slice();
  const seenCells = new Set();
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    if (a.i !== i) {
      throw new Error(`Action index mismatch at ${i}: got ${a.i}`);
    }
    if (a.cell !== a.r * 9 + a.c) {
      throw new Error(`Coordinate mismatch at action ${i}`);
    }
    if (seenCells.has(a.cell)) {
      throw new Error(`Backtrack/overwrite detected at cell ${a.cell}`);
    }
    if (!isPlacementLegal(board, a.cell, a.value)) {
      throw new Error(
        `Illegal placement at action ${i}: cell=${a.cell} val=${a.value}`,
      );
    }
    board[a.cell] = a.value;
    seenCells.add(a.cell);
  }

  const emptyTotal = initialBoard.filter((v) => v === null).length;
  const cellsPlaced = actions.length;
  const completeValid = isBoardValidComplete(board, initialBoard);
  const matchesUnique =
    completeValid &&
    expectedSolution !== null &&
    boardToString(board) === boardToString(expectedSolution);
  const solved = completeValid && matchesUnique;
  const finalScore = cellsPlaced + (solved ? 1000 : 0);

  return {
    board,
    emptyTotal,
    cellsPlaced,
    cellsRemaining: emptyTotal - cellsPlaced,
    completeValid,
    matchesUnique,
    solved,
    isCleared: solved,
    finalScore,
    framesOrMoves: actions.length,
    backtracks: 0,
  };
}

function executeSingleRun(spec, policy) {
  const t0 = performance.now();
  const initialBoard = generate(spec.difficulty, {
    seed: spec.seed,
    maxAttempts: 500,
  });
  const unique = isUniqueSolution(initialBoard);
  const expectedSolution = unique ? getUniqueSolution(initialBoard) : null;
  if (!unique || !expectedSolution) {
    throw new Error(
      `Generated puzzle ${spec.difficulty} seed=${spec.seed} is not uniquely solvable`,
    );
  }

  const out =
    policy === "baseline"
      ? runBaselineGreedySingles(initialBoard)
      : runTasHumanLogicOptimal(initialBoard);

  const replay = replayAndVerify(initialBoard, out.actions, expectedSolution);
  const elapsedMs = Math.round(performance.now() - t0);
  const puzzleStr = boardToString(initialBoard);
  const finalStr = boardToString(replay.board);
  const actionsJson = JSON.stringify(out.actions);
  const actionsHash = sha256(actionsJson);
  const determinismHash = sha256(
    JSON.stringify({
      puzzle: puzzleStr,
      finalBoard: finalStr,
      actionsHash,
      finalScore: replay.finalScore,
      framesOrMoves: replay.framesOrMoves,
      solved: replay.solved,
      isCleared: replay.isCleared,
    }),
  );

  return {
    puzzleStr,
    finalStr,
    actions: out.actions,
    actionsHash,
    determinismHash,
    elapsedMs,
    stalledReason: out.stalledReason,
    analysis: out.analysis || null,
    eliminationSteps: out.eliminationSteps ?? 0,
    totalLogicSteps: out.totalLogicSteps ?? out.actions.length,
    unique,
    ...replay,
  };
}

function runAll(outRunsDir) {
  fs.mkdirSync(outRunsDir, { recursive: true });
  const summaryRows = [];

  for (const spec of CASES) {
    for (const policy of ["baseline", "tas"]) {
      const levelId = `${spec.level}_s${spec.seed}_${policy}`;
      const agentId =
        policy === "baseline"
          ? "baseline_greedy_singles"
          : "tas_logic_optimal_backtrack_free";
      const tDouble = performance.now();
      const run1 = executeSingleRun(spec, policy);
      const run2 = executeSingleRun(spec, policy);
      const doubleRunElapsedMs = Math.round(performance.now() - tDouble);

      const doubleRunOk =
        run1.determinismHash === run2.determinismHash &&
        run1.actionsHash === run2.actionsHash &&
        run1.finalScore === run2.finalScore &&
        run1.framesOrMoves === run2.framesOrMoves &&
        run1.solved === run2.solved &&
        run1.isCleared === run2.isCleared &&
        run1.completeValid === run2.completeValid &&
        run1.matchesUnique === run2.matchesUnique;

      if (!doubleRunOk) {
        throw new Error(`Double-run mismatch for ${levelId}`);
      }

      const replayFile = `${GAME_ID}_${levelId}.json`;
      const payload = {
        schema_version: "1.0",
        game_id: GAME_ID,
        commit_sha: COMMIT_SHA,
        level_id: levelId,
        rng_seed: spec.seed,
        tick_rate_hz: 0,
        actions: run1.actions,
        final_score: run1.finalScore,
        frames_or_moves: run1.framesOrMoves,
        metric_label: METRIC_LABEL,
        higher_is_better: true,
        determinism_hash: run1.determinismHash,
        agent_id: agentId,
        verified_at: new Date().toISOString(),
        verified_double_run: true,
        solved: run1.solved,
        is_cleared: run1.isCleared,
        notes: `${spec.difficulty} (${spec.label}) seed=${spec.seed} ${policy}. Double-run & Sudoku invariant replay verified on pro5kvrdma2.`,
        extra: {
          upstream_repo: UPSTREAM_REPO,
          upstream_version: UPSTREAM_VERSION,
          license: LICENSE,
          difficulty_target: spec.difficulty,
          difficulty_label: spec.label,
          policy,
          solved: run1.solved,
          is_cleared: run1.isCleared,
          solution_valid: run1.completeValid,
          matches_unique_solution: run1.matchesUnique,
          puzzle_has_unique_solution: run1.unique,
          puzzle_givens: 81 - run1.emptyTotal,
          empty_cells: run1.emptyTotal,
          cells_placed: run1.cellsPlaced,
          cells_remaining: run1.cellsRemaining,
          backtracks: run1.backtracks,
          optimal_move_count: run1.emptyTotal,
          termination_reason: run1.solved
            ? "solved_exact_unique_backtrack_free"
            : run1.stalledReason || "incomplete",
          elimination_steps: run1.eliminationSteps,
          total_logic_steps: run1.totalLogicSteps,
          puzzle_board: run1.puzzleStr,
          final_board: run1.finalStr,
          actions_sha256: run1.actionsHash,
          run1_elapsed_ms: run1.elapsedMs,
          double_run_elapsed_ms: doubleRunElapsedMs,
          solver_rating: run1.analysis?.difficulty ?? null,
          solver_score: run1.analysis?.score ?? null,
          hardest_technique: run1.analysis?.hardestTechnique ?? null,
          hardest_rank: run1.analysis?.hardestRank ?? null,
          used_strategies: run1.analysis?.usedStrategies ?? null,
        },
      };

      const fullPath = path.join(outRunsDir, replayFile);
      fs.writeFileSync(fullPath, JSON.stringify(payload, null, 2) + "\n");

      summaryRows.push({
        replay_file: replayFile,
        level_id: levelId,
        difficulty: spec.difficulty,
        label: spec.label,
        seed: spec.seed,
        policy,
        agent_id: agentId,
        empty_cells: run1.emptyTotal,
        cells_placed: run1.cellsPlaced,
        cells_remaining: run1.cellsRemaining,
        final_score: run1.finalScore,
        frames_or_moves: run1.framesOrMoves,
        solved: run1.solved,
        is_cleared: run1.isCleared,
        solution_valid: run1.completeValid,
        matches_unique_solution: run1.matchesUnique,
        backtracks: run1.backtracks,
        verified_double_run: true,
        termination_reason: payload.extra.termination_reason,
        hardest_technique: payload.extra.hardest_technique,
        solver_score: payload.extra.solver_score,
        elimination_steps: run1.eliminationSteps,
        determinism_hash: run1.determinismHash,
        double_run_elapsed_ms: doubleRunElapsedMs,
      });

      console.log(
        `[VERIFIED] ${replayFile} | score=${run1.finalScore} | placed=${run1.cellsPlaced}/${run1.emptyTotal} | solved=${run1.solved} | backtracks=${run1.backtracks} | double_run_ms=${doubleRunElapsedMs}`,
      );
    }
  }

  const summary = {
    game_id: GAME_ID,
    upstream_repo: UPSTREAM_REPO,
    upstream_version: UPSTREAM_VERSION,
    commit_sha: COMMIT_SHA,
    license: LICENSE,
    metric_label: METRIC_LABEL,
    generated_at: new Date().toISOString(),
    node_version: process.version,
    total_runs: summaryRows.length,
    baseline_cleared: summaryRows.filter((r) => r.policy === "baseline" && r.is_cleared).length,
    tas_cleared: summaryRows.filter((r) => r.policy === "tas" && r.is_cleared).length,
    all_double_run_verified: summaryRows.every((r) => r.verified_double_run),
    runs: summaryRows,
  };

  fs.writeFileSync(
    path.join(__dirname, "summary.json"),
    JSON.stringify(summary, null, 2) + "\n",
  );
  console.log(
    `[SUMMARY] ${summary.total_runs} runs | baseline_cleared=${summary.baseline_cleared}/6 | tas_cleared=${summary.tas_cleared}/6 | all_verified=${summary.all_double_run_verified}`,
  );
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const defaultOut = path.resolve(__dirname, "../../../submissions/runs");
  const outRunsDir = process.argv[2] ? path.resolve(process.argv[2]) : defaultOut;
  runAll(outRunsDir);
}
