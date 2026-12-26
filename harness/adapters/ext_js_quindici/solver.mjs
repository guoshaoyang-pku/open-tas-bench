import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const Puzzle = require("./vendor/puzzle.js");
export const Scoring = require("./vendor/scoring.js");

const WORKER_PATH = path.join(__dirname, "vendor", "solverWorker.js");
const WORKER_CODE = fs.readFileSync(WORKER_PATH, "utf8");

export const DEFAULT_SEED = 0;

const DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

/**
 * Same admissible heuristic used by upstream solverWorker.js
 * (Manhattan distance + row/col linear conflict).
 */
export function heuristic(b) {
  let d = 0;
  for (let i = 0; i < 16; i++) {
    const v = b[i];
    if (!v) continue;
    const g = v - 1;
    d += Math.abs((i >> 2) - (g >> 2)) + Math.abs((i & 3) - (g & 3));
  }
  for (let r = 0; r < 4; r++) {
    for (let a = 0; a < 4; a++) {
      const va = b[r * 4 + a];
      if (!va || ((va - 1) >> 2) !== r) continue;
      for (let c = a + 1; c < 4; c++) {
        const vc = b[r * 4 + c];
        if (vc && ((vc - 1) >> 2) === r && vc < va) d += 2;
      }
    }
  }
  for (let c = 0; c < 4; c++) {
    for (let a = 0; a < 4; a++) {
      const va = b[a * 4 + c];
      if (!va || ((va - 1) & 3) !== c) continue;
      for (let r = a + 1; r < 4; r++) {
        const vc = b[r * 4 + c];
        if (vc && ((vc - 1) & 3) === c && vc < va) d += 2;
      }
    }
  }
  return d;
}

/**
 * Independently verify a sequence of tile slides using upstream Puzzle.applyMove / Puzzle.isGoal.
 */
export function verifyReplay(initialBoard, actions) {
  let b = initialBoard.slice();
  try {
    for (const tile of actions) {
      b = Puzzle.applyMove(b, tile);
    }
  } catch (err) {
    return { valid: false, solved: false, finalBoard: b, error: err.message };
  }
  return { valid: true, solved: Puzzle.isGoal(b), finalBoard: b, error: null };
}

/**
 * Baseline policy: bounded greedy descent using Manhattan + linear conflict.
 * Prefers unvisited states with lowest heuristic (ties broken deterministically by tile number).
 * Falls back to least-recently-visited neighbor if all neighbors were visited, capped at maxMoves.
 */
function solveBaselineGreedy(startBoard, maxMoves) {
  let board = startBoard.slice();
  const actions = [];
  const visited = new Map(); // hex -> last step index
  visited.set(Puzzle.toHex(board), 0);
  let prevBlank = -1;

  for (let step = 1; step <= maxMoves; step++) {
    if (Puzzle.isGoal(board)) {
      return {
        actions,
        solved: true,
        status: "solved",
        finalBoard: board,
        boundsVisited: [],
        initialH: heuristic(startBoard),
        finalH: 0,
      };
    }

    const z = board.indexOf(0);
    const zr = z >> 2;
    const zc = z & 3;
    const candidates = [];

    for (const [dr, dc] of DIRS) {
      const r = zr + dr;
      const c = zc + dc;
      if (r < 0 || r > 3 || c < 0 || c > 3) continue;
      const n = r * 4 + c;
      if (n === prevBlank) continue;
      const tile = board[n];
      const next = Puzzle.applyMove(board, tile);
      const h = heuristic(next);
      const hex = Puzzle.toHex(next);
      const lastSeen = visited.has(hex) ? visited.get(hex) : -1;
      candidates.push({ tile, next, h, hex, n, lastSeen, isNew: lastSeen === -1 });
    }

    if (candidates.length === 0) break;

    candidates.sort((a, b) => {
      if (a.isNew !== b.isNew) return a.isNew ? -1 : 1;
      if (a.h !== b.h) return a.h - b.h;
      if (a.lastSeen !== b.lastSeen) return a.lastSeen - b.lastSeen;
      return a.tile - b.tile;
    });

    const chosen = candidates[0];
    board = chosen.next;
    prevBlank = z;
    actions.push(chosen.tile);
    visited.set(chosen.hex, step);
  }

  const solved = Puzzle.isGoal(board);
  return {
    actions,
    solved,
    status: solved ? "solved" : "max_moves_exceeded",
    finalBoard: board,
    boundsVisited: [],
    initialH: heuristic(startBoard),
    finalH: heuristic(board),
  };
}

/**
 * Upstream TAS policy: runs verbatim vendor/solverWorker.js (IDA* with
 * Manhattan distance + linear conflict) inside a minimal Node vm shim.
 */
function solveUpstreamIdaStar(startBoard) {
  let result = null;
  const boundsVisited = [];
  const sandbox = {
    onmessage: null,
    postMessage(msg) {
      if (msg.type === "progress") boundsVisited.push(msg.bound);
      else if (msg.type === "done" || msg.type === "error") result = msg;
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(WORKER_CODE, sandbox, { filename: "vendor/solverWorker.js" });
  if (typeof sandbox.onmessage !== "function") {
    throw new Error("Upstream solverWorker.js did not register onmessage handler");
  }
  sandbox.onmessage({ data: { board: startBoard.slice() } });
  if (!result || result.type !== "done") {
    throw new Error(`Upstream IDA* failed: ${result ? result.message : "no response"}`);
  }

  const check = verifyReplay(startBoard, result.solution);
  return {
    actions: result.solution.slice(),
    solved: check.solved,
    status: check.solved ? "solved" : "unsolved",
    finalBoard: check.finalBoard,
    boundsVisited,
    initialH: heuristic(startBoard),
    finalH: heuristic(check.finalBoard),
  };
}

export const AGENTS = [
  {
    id: "baseline_greedy",
    tier: "baseline",
    label: "Bounded Greedy (Manhattan + Linear Conflict)",
    solve: (board, scenario) => solveBaselineGreedy(board, scenario.maxGreedyMoves),
  },
  {
    id: "upstream_idastar",
    tier: "tas_solver",
    label: "Upstream Quindici IDA* (Manhattan + Linear Conflict)",
    solve: (board) => solveUpstreamIdaStar(board),
  },
];
