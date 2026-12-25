import {
  AUTO_MOVE_DOWN_TIME_STEPS,
  DEFAULT_MATRIX_SIZE_X,
  DEFAULT_MATRIX_SIZE_Y,
  DEVELOPMENT_MATRIX_20_10,
  SCORE_TABLE,
  TETRIMINO_LIST,
  TETRIMINO_ROTATIONS,
  TETRIMINO_SIZE_X,
  TETRIMINO_SIZE_Y,
  previewPieceSequence,
  stampAndClear,
} from "./adapter.mjs";

const W = DEFAULT_MATRIX_SIZE_X;
const H = DEFAULT_MATRIX_SIZE_Y;

function isColliding(blocks, pieceIdx, rot, px, py) {
  const shape = TETRIMINO_LIST[pieceIdx][rot];
  for (let y = 0; y < TETRIMINO_SIZE_Y; y++) {
    const my = py + y;
    for (let x = 0; x < TETRIMINO_SIZE_X; x++) {
      if (!shape[y * TETRIMINO_SIZE_X + x]) continue;
      const mx = px + x;
      if (mx < 0 || mx >= W || my < 0 || my >= H) return true;
      if (blocks[my * W + mx]) return true;
    }
  }
  return false;
}

function hardDropY(blocks, pieceIdx, rot, px, py) {
  let y = py;
  while (!isColliding(blocks, pieceIdx, rot, px, y + 1)) y++;
  return y;
}

function spawnX() {
  return Math.round((W - TETRIMINO_SIZE_X) / 2); // matches tetrimino.reducer.ts
}

// Fast enumeration of all reachable (rot, x) via L, R, U from spawn (0, spawnX(), 0)
function enumeratePlacements(blocks, pieceIdx) {
  const sx = spawnX();
  const sy = 0;
  if (isColliding(blocks, pieceIdx, 0, sx, sy)) return [];

  const visited = new Map();
  const keyOf = (r, x) => r * 32 + (x + 8);
  const q = [{ r: 0, x: sx, path: [] }];
  visited.set(keyOf(0, sx), []);

  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    // L
    if (!isColliding(blocks, pieceIdx, cur.r, cur.x - 1, sy)) {
      const k = keyOf(cur.r, cur.x - 1);
      if (!visited.has(k)) {
        const p = cur.path.concat("L");
        visited.set(k, p);
        q.push({ r: cur.r, x: cur.x - 1, path: p });
      }
    }
    // R
    if (!isColliding(blocks, pieceIdx, cur.r, cur.x + 1, sy)) {
      const k = keyOf(cur.r, cur.x + 1);
      if (!visited.has(k)) {
        const p = cur.path.concat("R");
        visited.set(k, p);
        q.push({ r: cur.r, x: cur.x + 1, path: p });
      }
    }
    // U (clockwise rotate, no wall kick)
    const nr = (cur.r + 1) % TETRIMINO_ROTATIONS;
    if (!isColliding(blocks, pieceIdx, nr, cur.x, sy)) {
      const k = keyOf(nr, cur.x);
      if (!visited.has(k)) {
        const p = cur.path.concat("U");
        visited.set(k, p);
        q.push({ r: nr, x: cur.x, path: p });
      }
    }
  }

  const out = [];
  const seenBoard = new Set();
  for (const node of q) {
    const dy = hardDropY(blocks, pieceIdx, node.r, node.x, sy);
    const { blocks: nextBlocks, cleared } = stampAndClear(blocks, W, H, {
      index: pieceIdx,
      rotation: node.r,
      x: node.x,
      y: dy,
    });
    const bkey = cleared + ":" + nextBlocks.join("");
    if (seenBoard.has(bkey)) continue;
    seenBoard.add(bkey);
    out.push({
      blocks: nextBlocks,
      cleared,
      path: node.path,
    });
  }
  return out;
}

function boardFeatures(blocks) {
  const heights = new Int32Array(W);
  let holes = 0;
  let coveredCells = 0;
  let maxH = 0;
  let aggH = 0;
  let rowTrans = 0;
  let colTrans = 0;

  for (let x = 0; x < W; x++) {
    let seenBlock = false;
    let colBlocksAbove = 0;
    for (let y = 0; y < H; y++) {
      const filled = blocks[y * W + x] !== 0;
      if (filled) {
        if (!seenBlock) {
          seenBlock = true;
          heights[x] = H - y;
          aggH += heights[x];
          if (heights[x] > maxH) maxH = heights[x];
        }
        colBlocksAbove++;
      } else if (seenBlock) {
        holes++;
        coveredCells += colBlocksAbove;
      }
    }
  }

  // Transitions
  for (let y = 0; y < H; y++) {
    let prev = 1; // left wall
    for (let x = 0; x < W; x++) {
      const cur = blocks[y * W + x] ? 1 : 0;
      if (cur !== prev) rowTrans++;
      prev = cur;
    }
    if (prev !== 1) rowTrans++; // right wall
  }
  for (let x = 0; x < W; x++) {
    let prev = 0; // ceiling
    for (let y = 0; y < H; y++) {
      const cur = blocks[y * W + x] ? 1 : 0;
      if (cur !== prev) colTrans++;
      prev = cur;
    }
    if (prev !== 1) colTrans++; // floor
  }

  let bumpAll = 0;
  for (let x = 0; x < W - 1; x++) {
    bumpAll += Math.abs(heights[x] - heights[x + 1]);
  }
  let bump9 = 0;
  for (let x = 0; x < W - 2; x++) {
    bump9 += Math.abs(heights[x] - heights[x + 1]);
  }

  // Well depth in rightmost column (col 9)
  let well9Depth = 0;
  let well9Clean = true;
  for (let y = H - 1; y >= 0; y--) {
    if (blocks[y * W + (W - 1)]) {
      well9Clean = false;
      break;
    }
  }
  if (well9Clean) {
    let y = H - 1;
    while (y >= 0) {
      let full9 = true;
      for (let x = 0; x < W - 1; x++) {
        if (!blocks[y * W + x]) {
          full9 = false;
          break;
        }
      }
      if (full9) well9Depth++;
      else break;
      y--;
    }
  }

  // Check if col 9 has any holes or overhangs
  let col9H = heights[W - 1];
  let col8H = heights[W - 2];

  return {
    heights,
    aggH,
    maxH,
    holes,
    coveredCells,
    bumpAll,
    bump9,
    rowTrans,
    colTrans,
    well9Depth,
    col9H,
    col8H,
  };
}

function evalBaseline(blocks, cleared) {
  const f = boardFeatures(blocks);
  return (
    cleared * 0.76 -
    f.aggH * 0.51 -
    f.holes * 0.36 -
    f.bumpAll * 0.18
  );
}

function evalTasState(blocks, cumScore, linesCleared) {
  const f = boardFeatures(blocks);
  // Heavily reward Tetris score (1200 for 4-line vs 4*40=160 for singles)
  let val = cumScore * 1.8;
  // Clean survival + Tetris well shaping
  val -= f.holes * 260;
  val -= f.coveredCells * 18;
  val -= f.bump9 * 18;
  val -= f.rowTrans * 20;
  val -= f.colTrans * 28;
  // Keep right column (col 9) open as a Tetris well when board is safe
  if (f.maxH <= 14) {
    if (f.col9H === 0) val += 140;
    val += Math.min(f.well9Depth, 4) * 165;
    if (f.well9Depth >= 4) val += 220; // ready for a 4-line Tetris!
    val -= f.aggH * 4.5;
  } else {
    // Survival mode: flatten down immediately
    val -= f.maxH * 90;
    val -= f.aggH * 28;
    val -= f.bumpAll * 22;
  }
  if (f.maxH >= 17) val -= (f.maxH - 16) * 450;
  // Small tie-breaker favoring fewer wasted single/double clears when safe
  val += linesCleared * 4;
  return val;
}

function reconstructActions(node) {
  const segments = [];
  let cur = node;
  while (cur && cur.parent !== null) {
    segments.push(cur.movePath);
    cur = cur.parent;
  }
  segments.reverse();
  const actions = [];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    for (let j = 0; j < seg.length; j++) actions.push(seg[j]);
    actions.push("H");
    for (let t = 0; t < AUTO_MOVE_DOWN_TIME_STEPS; t++) actions.push("T");
  }
  return actions;
}

export function generateRun(seed, pieceHorizon, mode) {
  const seq = previewPieceSequence(seed, pieceHorizon + 1);
  const startBlocks = DEVELOPMENT_MATRIX_20_10.slice();

  if (mode === "baseline_greedy_1ply") {
    let blocks = startBlocks;
    let node = { parent: null, movePath: [] };
    let piecesPlaced = 0;
    for (let i = 0; i < pieceHorizon; i++) {
      const pIdx = seq[i];
      const candidates = enumeratePlacements(blocks, pIdx);
      if (candidates.length === 0) break;
      let best = null;
      let bestVal = -Infinity;
      for (const c of candidates) {
        const v = evalBaseline(c.blocks, c.cleared);
        if (v > bestVal) {
          bestVal = v;
          best = c;
        }
      }
      blocks = best.blocks;
      node = { parent: node, movePath: best.path };
      piecesPlaced++;
    }
    return { actions: reconstructActions(node), piecesPlaced };
  }

  // Beam-32 lookahead with Tetris well maximization
  const BEAM_WIDTH = 32;
  let beam = [
    {
      blocks: startBlocks,
      score: 0,
      lines: 0,
      parent: null,
      movePath: [],
      val: evalTasState(startBlocks, 0, 0),
    },
  ];
  let bestFinished = beam[0];
  let piecesPlaced = 0;

  for (let i = 0; i < pieceHorizon; i++) {
    const pIdx = seq[i];
    const nextMap = new Map();

    for (let b = 0; b < beam.length; b++) {
      const st = beam[b];
      const candidates = enumeratePlacements(st.blocks, pIdx);
      if (candidates.length === 0) continue;
      for (let c = 0; c < candidates.length; c++) {
        const cand = candidates[c];
        const newScore = st.score + (SCORE_TABLE[cand.cleared] || 0);
        const newLines = st.lines + cand.cleared;
        const val = evalTasState(cand.blocks, newScore, newLines);
        const key = cand.blocks.join("");
        const prev = nextMap.get(key);
        if (!prev || newScore > prev.score || (newScore === prev.score && val > prev.val)) {
          nextMap.set(key, {
            blocks: cand.blocks,
            score: newScore,
            lines: newLines,
            parent: st,
            movePath: cand.path,
            val,
          });
        }
      }
    }

    if (nextMap.size === 0) break;
    const arr = Array.from(nextMap.values());
    arr.sort((a, b) => b.val - a.val);
    beam = arr.slice(0, BEAM_WIDTH);
    piecesPlaced = i + 1;

    // Track best score overall
    for (let b = 0; b < beam.length; b++) {
      if (beam[b].score > bestFinished.score || (beam[b].score === bestFinished.score && beam[b].val > bestFinished.val)) {
        bestFinished = beam[b];
      }
    }
  }

  // Pick highest scoring final state among surviving beam (or bestFinished if topped out)
  let winner = bestFinished;
  if (piecesPlaced === pieceHorizon) {
    winner = beam[0];
    for (let b = 1; b < beam.length; b++) {
      if (beam[b].score > winner.score) winner = beam[b];
    }
  }

  return { actions: reconstructActions(winner), piecesPlaced };
}
