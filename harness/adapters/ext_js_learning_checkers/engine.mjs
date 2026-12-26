import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const UPSTREAM_DIR = process.env.UPSTREAM_DIR || "/dev/shm/learning_checkers_tas";

// Matches upstream script.js INITIAL_PIECES and CHECKERS_RULES verbatim.
export const INITIAL_PIECES = [
  { posY: 0, posX: 1, color: "black" }, { posY: 0, posX: 3, color: "black" },
  { posY: 0, posX: 5, color: "black" }, { posY: 0, posX: 7, color: "black" },
  { posY: 1, posX: 0, color: "black" }, { posY: 1, posX: 2, color: "black" },
  { posY: 1, posX: 4, color: "black" }, { posY: 1, posX: 6, color: "black" },
  { posY: 2, posX: 1, color: "black" }, { posY: 2, posX: 3, color: "black" },
  { posY: 2, posX: 5, color: "black" }, { posY: 2, posX: 7, color: "black" },
  { posY: 5, posX: 0, color: "white" }, { posY: 5, posX: 2, color: "white" },
  { posY: 5, posX: 4, color: "white" }, { posY: 5, posX: 6, color: "white" },
  { posY: 6, posX: 1, color: "white" }, { posY: 6, posX: 3, color: "white" },
  { posY: 6, posX: 5, color: "white" }, { posY: 6, posX: 7, color: "white" },
  { posY: 7, posX: 0, color: "white" }, { posY: 7, posX: 2, color: "white" },
  { posY: 7, posX: 4, color: "white" }, { posY: 7, posX: 6, color: "white" },
];

export const CHECKERS_RULES = {
  italian: {
    version: "italian",
    whiteStarts: true,
    menCanCaptureKings: false,
    strictCapturePriority: true,
    flyingKings: false,
    menCaptureBackward: false,
  },
  english: {
    version: "english",
    whiteStarts: false,
    menCanCaptureKings: true,
    strictCapturePriority: false,
    flyingKings: false,
    menCaptureBackward: false,
  },
  brazilian: {
    version: "brazilian",
    whiteStarts: true,
    menCanCaptureKings: true,
    strictCapturePriority: true,
    flyingKings: true,
    menCaptureBackward: true,
  },
};

function loadUpstreamMachine() {
  const machinePath = path.join(UPSTREAM_DIR, "machine.js");
  const code = fs.readFileSync(machinePath, "utf8");
  const sandbox = {
    checkersRules(version) {
      return CHECKERS_RULES[version] || CHECKERS_RULES.italian;
    },
    console,
    Math,
    Object,
    Array,
    Infinity,
  };
  vm.createContext(sandbox);
  vm.runInContext(
    `${code}\n;globalThis.__exports = { LogicalBoard, LogicalMoveEngine, MachinePlayer };`,
    sandbox,
    { filename: machinePath }
  );
  return sandbox.__exports;
}

export const { LogicalBoard, LogicalMoveEngine, MachinePlayer } = loadUpstreamMachine();

export function createInitialBoard() {
  const cells = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (const p of INITIAL_PIECES) {
    cells[p.posY][p.posX] = { color: p.color, isQueen: false };
  }
  return new LogicalBoard(cells);
}

export function serializeBoard(board) {
  let out = "";
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const c = board.get(x, y);
      if (!c) out += ".";
      else if (c.color === "white") out += c.isQueen ? "W" : "w";
      else out += c.isQueen ? "B" : "b";
    }
    if (y < 7) out += "/";
  }
  return out;
}

export function countMaterial(board, color) {
  let men = 0;
  let kings = 0;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const c = board.get(x, y);
      if (!c || c.color !== color) continue;
      if (c.isQueen) kings++;
      else men++;
    }
  }
  return { men, kings, total: men + kings, weighted: men + kings * 3 };
}

export function moveKey(mv) {
  return `${mv.fromX},${mv.fromY}->${mv.toX},${mv.toY}` + (mv.eatPositions.length ? `x${mv.eatPositions.length}` : "");
}

export function applyOpening(board, rules, openingMoves) {
  let turn = rules.whiteStarts ? "white" : "black";
  const applied = [];
  for (const spec of openingMoves) {
    const legal = LogicalMoveEngine.getAllMoves(board, turn, rules);
    const match = legal.find(
      (m) => m.fromX === spec.fromX && m.fromY === spec.fromY && m.toX === spec.toX && m.toY === spec.toY
    );
    if (!match) {
      throw new Error(
        `Illegal opening move for ${turn} under ${rules.version}: ${spec.fromX},${spec.fromY}->${spec.toX},${spec.toY}`
      );
    }
    board.applyMove(match);
    applied.push({ color: turn, move: moveKey(match), forced: true });
    turn = turn === "white" ? "black" : "white";
  }
  return { turn, applied };
}

export function playMatch(scenario, agent, opponent, maxPlies = 160) {
  const rules = CHECKERS_RULES[scenario.version] || CHECKERS_RULES.italian;
  const board = createInitialBoard();
  const { turn: startTurn, applied } = applyOpening(board, rules, scenario.openingMoves);

  const actions = applied.map((a) => a.move);
  let turn = startTurn;
  let plies = 0;
  let totalNodes = 0;
  let totalTTHits = 0;
  let quietPlies = 0;
  let outcome = "draw";
  let endReason = "max_plies";
  const seenStates = new Map();

  while (plies < maxPlies) {
    const key = `${turn}:${serializeBoard(board)}`;
    const count = (seenStates.get(key) || 0) + 1;
    seenStates.set(key, count);
    if (count >= 3) {
      outcome = "draw";
      endReason = "repetition";
      break;
    }

    if (quietPlies >= 60) {
      outcome = "draw";
      endReason = "quiet_limit";
      break;
    }

    const legal = LogicalMoveEngine.getAllMoves(board, turn, rules);
    if (!legal.length) {
      const wCount = countMaterial(board, "white").total;
      const bCount = countMaterial(board, "black").total;
      // Match upstream game.js no-moves rule.
      const winner = turn === "white" ? (wCount > bCount ? "white" : "black") : (bCount > wCount ? "black" : "white");
      outcome = winner === "white" ? "win" : "loss";
      endReason = "no_moves";
      break;
    }

    const chooser = turn === "white" ? agent : opponent;
    const chosen = chooser.chooseMove(board, turn, rules, legal);
    totalNodes += chosen.nodes || 0;
    totalTTHits += chosen.ttHits || 0;

    const mv = chosen.move;
    if (!mv) {
      outcome = turn === "white" ? "loss" : "win";
      endReason = "no_move_returned";
      break;
    }

    const piece = board.get(mv.fromX, mv.fromY);
    const willPromote = piece && !piece.isQueen && (piece.color === "white" ? mv.toY === 0 : mv.toY === 7);
    if (mv.eatPositions.length > 0 || willPromote) quietPlies = 0;
    else quietPlies++;

    board.applyMove(mv);
    actions.push(moveKey(mv));
    plies++;

    const wMat = countMaterial(board, "white");
    const bMat = countMaterial(board, "black");
    if (wMat.total === 0) {
      outcome = "loss";
      endReason = "all_captured";
      break;
    }
    if (bMat.total === 0) {
      outcome = "win";
      endReason = "all_captured";
      break;
    }

    turn = turn === "white" ? "black" : "white";
  }

  const wFinal = countMaterial(board, "white");
  const bFinal = countMaterial(board, "black");

  return {
    outcome,
    endReason,
    plies,
    actions,
    finalBoard: serializeBoard(board),
    finalMaterialDiff: wFinal.weighted - bFinal.weighted,
    whiteMaterial: wFinal,
    blackMaterial: bFinal,
    totalNodes,
    totalTTHits,
  };
}
