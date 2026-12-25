// Exact dependency-free ESM port of qntm/hatetris (MIT, commit ffd85f505fb3b6a6138ba89cade2e059ebcad7ca)
// Sources:
//   src/rotation-systems/hatetris-rotation-system.ts
//   src/enemy-ais/tree.ts
//   src/enemy-ais/hatetris-ai.ts
//   src/components/Game/logic.ts
//   src/replay-codecs/hex.ts
//   src/replay-codecs/raw.ts

export const WELL_WIDTH = 10;
export const WELL_DEPTH = 20;
export const BAR = 4;
export const MOVES = ["L", "R", "D", "U"];
export const PIECE_IDS = ["I", "J", "L", "O", "S", "T", "Z"];
export const WORST_PIECES = "SZOILJT".split("");

const UNMODIFIED = {
  I: [
    ["....", "####", "....", "...."],
    ["..#.", "..#.", "..#.", "..#."],
    ["....", "....", "####", "...."],
    [".#..", ".#..", ".#..", ".#.."],
  ],
  J: [
    ["....", ".##.", ".#..", ".#.."],
    ["....", "###.", "..#.", "...."],
    ["..#.", "..#.", ".##.", "...."],
    ["....", ".#..", ".###", "...."],
  ],
  L: [
    ["....", ".###", ".#..", "...."],
    ["....", ".##.", "..#.", "..#."],
    ["....", "..#.", "###.", "...."],
    [".#..", ".#..", ".##.", "...."],
  ],
  O: [
    ["....", ".##.", ".##.", "...."],
    ["....", ".##.", ".##.", "...."],
    ["....", ".##.", ".##.", "...."],
    ["....", ".##.", ".##.", "...."],
  ],
  S: [
    ["....", "..##", ".##.", "...."],
    ["....", ".#..", ".##.", "..#."],
    ["....", ".##.", "##..", "...."],
    [".#..", ".##.", "..#.", "...."],
  ],
  T: [
    ["....", ".###", "..#.", "...."],
    ["....", "..#.", ".##.", "..#."],
    ["....", ".#..", "###.", "...."],
    [".#..", ".##.", ".#..", "...."],
  ],
  Z: [
    ["....", ".##.", "..##", "...."],
    ["....", "..#.", ".##.", ".#.."],
    ["....", "##..", ".##.", "...."],
    ["..#.", ".##.", ".#..", "...."],
  ],
};

export const rotations = Object.fromEntries(
  Object.entries(UNMODIFIED).map(([pieceId, visuals]) => [
    pieceId,
    visuals.map((visual) => {
      let xMin = Infinity;
      let xMax = -Infinity;
      let yMin = Infinity;
      let yMax = -Infinity;

      const allRows = visual.map((visualRow, y) => {
        let row = 0;
        for (let x = 0; x < visualRow.length; x++) {
          if (visualRow[x] === "#") {
            row += 1 << x;
            if (x < xMin) xMin = x;
            if (x + 1 > xMax) xMax = x + 1;
            if (y < yMin) yMin = y;
            if (y + 1 > yMax) yMax = y + 1;
          }
        }
        return row;
      });

      const rows = allRows.slice(yMin, yMax).map((row) => row >> xMin);
      return {
        xMin,
        yMin,
        xDim: xMax - xMin,
        yDim: yMax - yMin,
        rows,
      };
    }),
  ])
);

export function placeNewPiece(wellWidth, pieceId) {
  return {
    id: pieceId,
    x: Math.floor((wellWidth - 4) / 2),
    y: 0,
    o: 0,
  };
}

export const hatetrisRotationSystem = { placeNewPiece, rotations };

export class Tree {
  constructor() {
    this.map = new Map();
    this.value = undefined;
  }

  set(path, value, pathIndex = 0) {
    if (pathIndex === path.length) {
      this.value = value;
    } else {
      const pathElement = path[pathIndex];
      if (pathElement === undefined) {
        throw Error("path index out of bounds");
      }
      let subTree = this.map.get(pathElement);
      if (subTree === undefined) {
        subTree = new Tree();
        this.map.set(pathElement, subTree);
      }
      subTree.set(path, value, pathIndex + 1);
    }
  }

  get(path, pathIndex = 0) {
    if (pathIndex === path.length) {
      return this.value;
    } else {
      const pathElement = path[pathIndex];
      if (pathElement === undefined) {
        throw Error("path index out of bounds");
      }
      const subTree = this.map.get(pathElement);
      if (subTree === undefined) {
        return undefined;
      }
      return subTree.get(path, pathIndex + 1);
    }
  }

  *entries() {
    if (this.value !== undefined) {
      yield [[], this.value];
    }
    for (const [pathElement, subTree] of this.map.entries()) {
      for (const [path, value] of subTree.entries()) {
        yield [[pathElement, ...path], value];
      }
    }
  }
}

export function hatetrisAi(currentCoreState, currentAiState, getNextCoreStates) {
  if (currentAiState === undefined) {
    currentAiState = {
      numWellsSeen: 0,
      shared: {
        numWellsSeen: 0,
        lookup: new Tree(),
      },
    };
  }

  if (currentAiState.numWellsSeen < currentAiState.shared.numWellsSeen) {
    for (const [, sightings] of currentAiState.shared.lookup.entries()) {
      for (let i = 0; i < sightings.length; i++) {
        if (sightings[i] >= currentAiState.numWellsSeen) {
          sightings.splice(i, sightings.length - i);
          break;
        }
      }
    }
    currentAiState.shared.numWellsSeen = currentAiState.numWellsSeen;
  }

  const shared = currentAiState.shared;
  const sightings = shared.lookup.get(currentCoreState.well);
  if (sightings === undefined) {
    shared.lookup.set(currentCoreState.well, [shared.numWellsSeen]);
  } else {
    sightings.push(shared.numWellsSeen);
  }
  shared.numWellsSeen++;

  const nextAiState = {
    numWellsSeen: currentAiState.numWellsSeen + 1,
    shared,
  };

  const evaluations = WORST_PIECES.map((pieceId, pieceRanking) => {
    const nextCoreStates = getNextCoreStates(currentCoreState, pieceId);
    let maxLoops = -Infinity;
    let highestPeak = -Infinity;
    for (let i = 0; i < nextCoreStates.length; i++) {
      const nextCoreState = nextCoreStates[i];
      const loops = (shared.lookup.get(nextCoreState.well) ?? []).length;
      if (loops > maxLoops) maxLoops = loops;

      let rating = nextCoreState.well.findIndex((row) => row !== 0);
      if (rating === -1) rating = nextCoreState.well.length;
      if (rating > highestPeak) highestPeak = rating;
    }
    return { pieceId, maxLoops, highestPeak, pieceRanking };
  });

  evaluations.sort(
    (a, b) =>
      a.maxLoops - b.maxLoops ||
      a.highestPeak - b.highestPeak ||
      a.pieceRanking - b.pieceRanking
  );

  return [evaluations[0].pieceId, nextAiState];
}

export function getLogic({
  bar = BAR,
  rotationSystem = hatetrisRotationSystem,
  wellDepth = WELL_DEPTH,
  wellWidth = WELL_WIDTH,
} = {}) {
  const fullRowMask = (1 << wellWidth) - 1;

  const getHashCode = (piece) => (piece.x * (wellDepth + 3) + piece.y) * 4 + piece.o;

  const getNextState = (wellState, move) => {
    let nextWell = wellState.core.well;
    let nextScore = wellState.core.score;
    const nextAiState = wellState.ai;
    const piece = wellState.piece;

    if (piece === null) {
      throw Error("Can't get next well state if there is no piece in the well");
    }

    let nextPiece = { id: piece.id, x: piece.x, y: piece.y, o: piece.o };
    if (move === "L") nextPiece.x--;
    if (move === "R") nextPiece.x++;
    if (move === "D") nextPiece.y++;
    if (move === "U") nextPiece.o = (nextPiece.o + 1) % 4;

    const orientation = rotationSystem.rotations[nextPiece.id][nextPiece.o];
    const xActual = nextPiece.x + orientation.xMin;
    const yActual = nextPiece.y + orientation.yMin;

    let obstructed = false;
    if (
      xActual < 0 ||
      xActual + orientation.xDim > wellWidth ||
      yActual < 0 ||
      yActual + orientation.yDim > wellDepth
    ) {
      obstructed = true;
    } else {
      for (let y = 0; y < orientation.yDim; y++) {
        if (wellState.core.well[yActual + y] & (orientation.rows[y] << xActual)) {
          obstructed = true;
          break;
        }
      }
    }

    if (obstructed) {
      if (move === "D") {
        nextWell = wellState.core.well.slice();
        const lockOrient = rotationSystem.rotations[piece.id][piece.o];
        const lx = piece.x + lockOrient.xMin;
        const ly = piece.y + lockOrient.yMin;

        for (let row = 0; row < lockOrient.yDim; row++) {
          nextWell[ly + row] |= lockOrient.rows[row] << lx;
        }

        // Preserve exact upstream qntm/hatetris loop (k > 1)
        for (let row = 0; row < lockOrient.yDim; row++) {
          if (ly >= bar && nextWell[ly + row] === fullRowMask) {
            for (let k = ly + row; k > 1; k--) {
              nextWell[k] = nextWell[k - 1];
            }
            nextWell[0] = 0;
            nextScore++;
          }
        }
        nextPiece = null;
      } else {
        nextPiece = piece;
      }
    }

    return {
      core: { well: nextWell, score: nextScore },
      ai: nextAiState,
      piece: nextPiece,
    };
  };

  const getNextCoreStates = (core, pieceId) => {
    let piece = rotationSystem.placeNewPiece(wellWidth, pieceId);

    while (piece.y + 4 < wellDepth && core.well[piece.y + 4] === 0) {
      piece = getNextState({ core, ai: undefined, piece }, "D").piece;
    }

    const piecePositions = [piece];
    const seen = new Set();
    seen.add(getHashCode(piece));
    const possibleFutures = [];

    let i = 0;
    while (i < piecePositions.length) {
      piece = piecePositions[i];
      for (let m = 0; m < 4; m++) {
        const nextState = getNextState({ core, ai: undefined, piece }, MOVES[m]);
        const newPiece = nextState.piece;
        if (newPiece === null) {
          possibleFutures.push(nextState.core);
        } else {
          const newHashCode = getHashCode(newPiece);
          if (!seen.has(newHashCode)) {
            piecePositions.push(newPiece);
            seen.add(newHashCode);
          }
        }
      }
      i++;
    }
    return possibleFutures;
  };

  const getFirstWellState = (enemyAi = hatetrisAi) => {
    const firstCoreState = { well: Array(wellDepth).fill(0), score: 0 };
    const [firstPieceId, firstAiState] = enemyAi(firstCoreState, undefined, getNextCoreStates);
    return {
      core: firstCoreState,
      ai: firstAiState,
      piece: rotationSystem.placeNewPiece(wellWidth, firstPieceId),
    };
  };

  const replayMoves = (moves, enemyAi = hatetrisAi) => {
    let wellState = getFirstWellState(enemyAi);
    let gameOver = false;
    let piecesPlaced = 0;
    let movesApplied = 0;
    const pieceCounts = { I: 0, J: 0, L: 0, O: 0, S: 0, T: 0, Z: 0 };
    const pieceSequence = [wellState.piece.id];
    pieceCounts[wellState.piece.id]++;

    for (let i = 0; i < moves.length; i++) {
      const move = moves[i];
      if (move !== "L" && move !== "R" && move !== "D" && move !== "U") {
        throw Error(`Invalid move at index ${i}: ${move}`);
      }
      if (gameOver) break;
      wellState = getNextState(wellState, move);
      movesApplied++;
      if (wellState.core.well[bar - 1] !== 0) {
        gameOver = true;
        piecesPlaced++;
        break;
      }
      if (wellState.piece === null) {
        piecesPlaced++;
        const [nextPieceId, nextAiState] = enemyAi(
          wellState.core,
          wellState.ai,
          getNextCoreStates
        );
        wellState.ai = nextAiState;
        wellState.piece = rotationSystem.placeNewPiece(wellWidth, nextPieceId);
        pieceSequence.push(nextPieceId);
        pieceCounts[nextPieceId]++;
      }
    }

    return {
      score: wellState.core.score,
      well: wellState.core.well,
      gameOver,
      piecesPlaced,
      movesApplied,
      pieceCounts,
      pieceSequence,
      nextPiece: wellState.piece ? wellState.piece.id : null,
    };
  };

  return { getHashCode, getNextState, getNextCoreStates, getFirstWellState, replayMoves };
}

const HEX_FORWARD = {
  L: { L: "0", R: "1", D: "2", U: "3" },
  R: { L: "4", R: "5", D: "6", U: "7" },
  D: { L: "8", R: "9", D: "A", U: "B" },
  U: { L: "C", R: "D", D: "E", U: "F" },
};

const HEX_REVERSE = {
  0: ["L", "L"], 1: ["L", "R"], 2: ["L", "D"], 3: ["L", "U"],
  4: ["R", "L"], 5: ["R", "R"], 6: ["R", "D"], 7: ["R", "U"],
  8: ["D", "L"], 9: ["D", "R"], A: ["D", "D"], B: ["D", "U"],
  C: ["U", "L"], D: ["U", "R"], E: ["U", "D"], F: ["U", "U"],
};

export function encodeRaw(moves) {
  return moves.join("");
}

export function decodeRaw(str) {
  return str.trim().split("");
}

export function encodeHex(moves) {
  return moves
    .map((m1, i) => {
      if (i % 2 === 1) return "";
      const m2 = i + 1 < moves.length ? moves[i + 1] : "D";
      return HEX_FORWARD[m1][m2];
    })
    .join("")
    .replace(/(....)/g, "$1 ")
    .trim();
}

export function decodeHex(str) {
  return str
    .replace(/\s+/g, "")
    .split("")
    .flatMap((c) => HEX_REVERSE[c] ?? []);
}
