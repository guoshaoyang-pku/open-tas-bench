import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { cloneBoard, isBoardComplete } from "./upstream_mjs/sudoku/board.mjs";
import { cellKey, getCandidatesForCell } from "./upstream_mjs/sudoku/candidates.mjs";
import { EMPTY_CELL, INDICES } from "./upstream_mjs/sudoku/constants.mjs";
import { boardToString, stringToBoard } from "./upstream_mjs/sudoku/serializer.mjs";
import { validateBoard } from "./upstream_mjs/sudoku/validator.mjs";
import { BacktrackingEngine } from "./upstream_mjs/solvers/backtracking.mjs";
import { propagateWithSteps } from "./upstream_mjs/solvers/constraint-propagation.mjs";
import { DLXEngine } from "./upstream_mjs/solvers/dlx.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const GAME_ID = "ext_js_mayaramyadav_sudoku";
export const UPSTREAM_REPO = "https://github.com/mayaramyadav/sudoku-solver";
export const UPSTREAM_COMMIT = "16f31bc5576a813e9cec154ba0ddd3ff805c0856";
export const UPSTREAM_LICENSE = "MIT";
export const UNSOLVED_PENALTY = 100000;
export const METRIC_LABEL = "Penalty-adjusted solver steps (steps + 100000 if unsolved, lower is better)";

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

export function loadPuzzles() {
  const p = path.join(__dirname, "puzzles.json");
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

export function encodeStep(step) {
  const prefix = step.type === "place" ? "P" : step.type === "backtrack" ? "B" : "R";
  return `${prefix}:${step.row},${step.col}=${step.value}`;
}

/**
 * Weaker baseline: upstream AC-3 / naked-singles constraint propagation ONLY (no backtracking fallback).
 * Honestly returns solved=false and status=stuck when propagation stalls.
 */
export function runBaselineAc3(board) {
  const start = performance.now();
  const workingBoard = cloneBoard(board);
  const steps = [];
  let stepCount = 0;

  const candidates = new Map();
  for (const r of INDICES) {
    for (const c of INDICES) {
      if (workingBoard[r][c] === EMPTY_CELL) {
        candidates.set(cellKey(r, c), getCandidatesForCell(workingBoard, r, c));
      }
    }
  }

  const status = propagateWithSteps(workingBoard, candidates, steps, () => {
    stepCount++;
  });
  const solved = status === "solved" && isBoardComplete(workingBoard) && validateBoard(workingBoard).valid;
  return {
    solved,
    status,
    board: workingBoard,
    durationMs: performance.now() - start,
    stepCount,
    backtrackCount: 0,
    steps,
    engineName: "Constraint Propagation (AC-3 / Naked Singles only)",
  };
}

export function runAgent(agentId, board) {
  if (agentId === "baseline_ac3_naked_singles") {
    return runBaselineAc3(board);
  }
  if (agentId === "mrv_backtracking_v1") {
    const res = BacktrackingEngine.solveWithSteps(board);
    const finalBoard = res.board ?? cloneBoard(board);
    const solved = Boolean(res.solved) && isBoardComplete(finalBoard) && validateBoard(finalBoard).valid;
    return {
      ...res,
      status: solved ? "solved" : "unsolvable",
      board: finalBoard,
      engineName: BacktrackingEngine.name,
    };
  }
  if (agentId === "dlx_exact_cover_v1") {
    const res = DLXEngine.solveWithSteps(board);
    const finalBoard = res.board ?? cloneBoard(board);
    const solved = Boolean(res.solved) && isBoardComplete(finalBoard) && validateBoard(finalBoard).valid;
    return {
      ...res,
      status: solved ? "solved" : "unsolvable",
      board: finalBoard,
      engineName: DLXEngine.name,
    };
  }
  throw new Error(`Unknown agentId: ${agentId}`);
}

export function replayActions(initialBoard, actions) {
  const b = cloneBoard(initialBoard);
  for (const act of actions) {
    const m = /^([PBR]):(\d),(\d)=(\d)$/.exec(act);
    if (!m) throw new Error(`Invalid action encoding: ${act}`);
    const [, kind, rStr, cStr, vStr] = m;
    const r = Number(rStr);
    const c = Number(cStr);
    const v = Number(vStr);
    if (kind === "P") {
      b[r][c] = v;
    } else {
      b[r][c] = EMPTY_CELL;
    }
  }
  return b;
}

export function verifyPreservesGivens(initialBoard, finalBoard) {
  for (const r of INDICES) {
    for (const c of INDICES) {
      if (initialBoard[r][c] !== EMPTY_CELL && finalBoard[r][c] !== initialBoard[r][c]) {
        return false;
      }
    }
  }
  return true;
}

export function computeHashes(levelId, agentId, solved, actions, finalBoardStr, finalScore) {
  const actionsSha = sha256Hex(JSON.stringify(actions));
  const stateSha = sha256Hex(finalBoardStr);
  const detPayload = JSON.stringify({
    game_id: GAME_ID,
    commit_sha: UPSTREAM_COMMIT,
    level_id: levelId,
    agent_id: agentId,
    solved,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
    final_score: finalScore,
  });
  return {
    actions_sha256: actionsSha,
    state_sha256: stateSha,
    determinism_hash: sha256Hex(detPayload),
  };
}

export function runOnce(puzzleDef, agentId) {
  const initialBoard = stringToBoard(puzzleDef.puzzle);
  if (!initialBoard) throw new Error(`Invalid puzzle string for ${puzzleDef.level_id}`);
  const clues = puzzleDef.puzzle.split("").filter((ch) => ch !== "0").length;
  const emptyCells = 81 - clues;

  const res = runAgent(agentId, initialBoard);
  const actions = res.steps.map(encodeStep);
  const replayed = replayActions(initialBoard, actions);

  if (!verifyPreservesGivens(initialBoard, replayed)) {
    throw new Error(`Givens violated on ${puzzleDef.level_id} / ${agentId}`);
  }
  const replayValid = validateBoard(replayed).valid;
  const replayComplete = isBoardComplete(replayed);
  const solved = Boolean(res.solved) && replayValid && replayComplete;

  const finalBoardStr = boardToString(replayed);
  const moves = actions.length;
  const finalScore = moves + (solved ? 0 : UNSOLVED_PENALTY);
  const filledByAgent = replayed.flat().filter((v) => v !== 0).length - clues;

  const hashes = computeHashes(puzzleDef.level_id, agentId, solved, actions, finalBoardStr, finalScore);

  return {
    solved,
    status: solved ? "solved" : res.status || "stuck",
    clues,
    empty_cells: emptyCells,
    filled_by_agent: filledByAgent,
    moves,
    backtracks: res.backtrackCount,
    duration_ms: Number(res.durationMs.toFixed(3)),
    final_score: finalScore,
    final_board: finalBoardStr,
    actions,
    engine_name: res.engineName,
    replay_valid: replayValid,
    ...hashes,
  };
}
