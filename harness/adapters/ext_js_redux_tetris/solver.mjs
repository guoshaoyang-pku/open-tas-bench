import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  HIGHLIGHT_COLOUR,
  SHAPE_NAMES,
  actionFromToken,
  initialState,
  mulberry32,
  previewPieceSequence,
  reducer,
  withSeededRandom,
} from "./adapter.mjs";

const W = BOARD_WIDTH;   // 12
const H = BOARD_HEIGHT;  // 20
const N = W * H;         // 240

const RAW_SHAPES = {
  I: { size: 4, cells: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0] },
  J: { size: 3, cells: [0, 0, 0, 1, 1, 1, 0, 0, 1] },
  L: { size: 3, cells: [0, 0, 0, 1, 1, 1, 1, 0, 0] },
  O: { size: 2, cells: [1, 1, 1, 1] },
  S: { size: 3, cells: [0, 0, 0, 0, 1, 1, 1, 1, 0] },
  T: { size: 3, cells: [0, 0, 0, 1, 1, 1, 0, 1, 0] },
  Z: { size: 3, cells: [0, 0, 0, 1, 1, 0, 0, 1, 1] },
};

function rotateCells(cells, size) {
  return cells.map(({ val, idx }) => {
    const row = Math.floor(idx / size);
    const col = idx - row * size;
    return { val, idx: size - 1 - row + col * size };
  });
}

function buildShapeTable() {
  const table = {};
  for (const name of SHAPE_NAMES) {
    const { size, cells } = RAW_SHAPES[name];
    const startX = Math.round((W - size) / 2);
    let cur = cells.map((val, idx) => ({ val, idx }));
    const rots = [];
    for (let r = 0; r < 4; r++) {
      const offsets = [];
      for (const { val, idx } of cur) {
        if (!val) continue;
        offsets.push([Math.floor(idx / size), idx % size]);
      }
      offsets.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      rots.push({ offsets, size, startX });
      cur = rotateCells(cur, size);
    }
    table[name] = { size, startX, rots };
  }
  return table;
}

const SHAPES = buildShapeTable();

function isValidFast(board, offsets, x, y) {
  for (let i = 0; i < offsets.length; i++) {
    const r = y + offsets[i][0];
    const c = x + offsets[i][1];
    if (c < 0 || c >= W || r < 0 || r >= H || board[r * W + c] !== 0) return false;
  }
  return true;
}

function placeAndClear(board, offsets, x, y, out) {
  out.set(board);
  for (let i = 0; i < offsets.length; i++) {
    out[(y + offsets[i][0]) * W + (x + offsets[i][1])] = 1;
  }
  let cleared = 0;
  let dstRow = H - 1;
  for (let r = H - 1; r >= 0; r--) {
    const base = r * W;
    let full = true;
    for (let c = 0; c < W; c++) {
      if (out[base + c] === 0) {
        full = false;
        break;
      }
    }
    if (full) {
      cleared++;
    } else {
      if (dstRow !== r) {
        const dBase = dstRow * W;
        for (let c = 0; c < W; c++) out[dBase + c] = out[base + c];
      }
      dstRow--;
    }
  }
  for (let r = dstRow; r >= 0; r--) {
    const base = r * W;
    for (let c = 0; c < W; c++) out[base + c] = 0;
  }
  return cleared;
}

function enumeratePlacements(board, shapeName, startY) {
  const def = SHAPES[shapeName];
  const placements = [];
  const seen = new Set();

  for (let rot = 0; rot < 4; rot++) {
    const rDef = def.rots[rot];
    let rotOk = true;
    for (let k = 0; k <= rot; k++) {
      if (!isValidFast(board, def.rots[k].offsets, def.startX, startY)) {
        rotOk = false;
        break;
      }
    }
    if (!rotOk) continue;

    let minX = def.startX;
    while (isValidFast(board, rDef.offsets, minX - 1, startY)) minX--;
    let maxX = def.startX;
    while (isValidFast(board, rDef.offsets, maxX + 1, startY)) maxX++;

    for (let x = minX; x <= maxX; x++) {
      let y = startY;
      while (isValidFast(board, rDef.offsets, x, y + 1)) y++;
      if (y === 0) continue; // triggers gameover in moveBlocks

      let sig = "";
      for (let i = 0; i < rDef.offsets.length; i++) {
        sig += `${y + rDef.offsets[i][0]},${x + rDef.offsets[i][1]};`;
      }
      if (seen.has(sig)) continue;
      seen.add(sig);

      placements.push({ rot, x, y, offsets: rDef.offsets, startX: def.startX });
    }
  }
  return placements;
}

function evalBaseline(board, cleared) {
  const heights = new Int32Array(W);
  let holes = 0, aggH = 0, maxH = 0;
  for (let c = 0; c < W; c++) {
    let seen = false, h = 0;
    for (let r = 0; r < H; r++) {
      const v = board[r * W + c];
      if (!seen && v !== 0) { seen = true; h = H - r; }
      else if (seen && v === 0) holes++;
    }
    heights[c] = h;
    aggH += h;
    if (h > maxH) maxH = h;
  }
  let bump = 0;
  for (let c = 0; c < W - 1; c++) bump += Math.abs(heights[c] - heights[c + 1]);
  return (
    cleared * 8.0
    - aggH * 0.51
    - holes * 4.5
    - bump * 0.28
    - maxH * 0.35
    - (maxH >= 17 ? (maxH - 16) * 20 : 0)
  );
}

function evalWellBoard(board, cleared) {
  const h = new Int32Array(W);
  let holes = 0, wellCells = 0, ct = 0, rt = 0;
  for (let c = 0; c < W; c++) {
    let seen = false, prev = 0, ch = 0;
    for (let r = 0; r < H; r++) {
      const v = board[r * W + c];
      if (!seen && v) { seen = true; ch = H - r; }
      else if (seen && !v) holes++;
      if (r > 0 && v !== prev) ct++;
      prev = v;
    }
    if (!prev) ct++;
    h[c] = ch;
  }
  for (let r = 0; r < H; r++) {
    let prev = 1, b = r * W;
    for (let c = 0; c < W; c++) {
      const v = board[b + c];
      if (v !== prev) rt++;
      prev = v;
    }
    if (!prev) rt++;
  }
  let maxPlay = 0, bump = 0;
  for (let c = 0; c < W - 1; c++) {
    const ch = h[c];
    if (ch > maxPlay) maxPlay = ch;
    if (c < W - 2) bump += Math.abs(ch - h[c + 1]);
  }
  for (let r = H - 1; r >= 0; r--) if (board[r * W + W - 1]) wellCells++;
  const wt = H - h[W - 1];
  let ready = 0;
  for (let r = wt - 1; r >= 0; r--) {
    let f = 0, b = r * W;
    for (let c = 0; c < W - 1; c++) if (board[b + c]) f++;
    if (f === W - 1) ready++;
  }
  let sc =
    -holes * 500
    - wellCells * 280
    - h[W - 1] * 140
    - bump * 18
    - ct * 14
    - rt * 8
    + Math.min(ready, 10) * 35
    - maxPlay * maxPlay * 10
    - (maxPlay >= 15 ? (maxPlay - 14) * 2000 : 0);
  if (cleared === 1) sc -= 200;
  if (cleared === 2) sc -= 250;
  if (cleared === 3) sc -= 300;
  return sc;
}

function planBeamMoves(seed, pieceHorizon, beamW = 32, tetrisCumWt = 2600, linePenalty = 120) {
  const seq = previewPieceSequence(seed, pieceHorizon + 5);
  let beam = [{
    board: new Uint8Array(N),
    startY: 0,
    score: 0,
    gameScore: 0,
    lines: 0,
    tetris: 0,
    parent: null,
    move: null,
  }];
  const buf = new Uint8Array(N);

  for (let i = 0; i < pieceHorizon; i++) {
    const shape = seq[i];
    const next = [];
    for (let b = 0; b < beam.length; b++) {
      const node = beam[b];
      const cands = enumeratePlacements(node.board, shape, node.startY);
      for (let j = 0; j < cands.length; j++) {
        const p = cands[j];
        const cl = placeAndClear(node.board, p.offsets, p.x, p.y, buf);
        const h = evalWellBoard(buf, cl);
        const gAdd = cl > 0 ? 25 ** cl : 0;
        const nTet = node.tetris + (cl === 4 ? 1 : 0);
        const nLines = node.lines + cl;
        const nG = node.gameScore + gAdd;
        const nb = new Uint8Array(buf);
        next.push({
          board: nb,
          startY: cl > 0 ? 1 : 0,
          score: h + nTet * tetrisCumWt + (cl === 4 ? 5000 : 0) - nLines * linePenalty,
          gameScore: nG,
          lines: nLines,
          tetris: nTet,
          parent: node,
          move: { rot: p.rot, x: p.x, y: p.y, startX: p.startX, startY: node.startY },
        });
      }
    }
    if (!next.length) break;
    next.sort((a, b) => b.score - a.score);
    const dedup = [];
    const seen = new Set();
    for (let k = 0; k < next.length; k++) {
      const n = next[k];
      let sig = "";
      for (let q = 0; q < N; q++) sig += n.board[q];
      if (seen.has(sig)) continue;
      seen.add(sig);
      dedup.push(n);
      if (dedup.length >= beamW) break;
    }
    beam = dedup;
  }

  beam.sort((a, b) => b.gameScore - a.gameScore);
  const moves = [];
  let cur = beam[0];
  while (cur && cur.parent) {
    moves.push(cur.move);
    cur = cur.parent;
  }
  moves.reverse();
  return moves;
}

export function generateRun(seed, pieceHorizon, mode) {
  const rng = mulberry32(seed);
  const seq = previewPieceSequence(seed, pieceHorizon + 5);
  const plannedMoves = mode === "tas_beam32_well"
    ? planBeamMoves(seed, pieceHorizon, 32, 2600, 120)
    : null;

  let state = initialState;
  const actions = [];
  let pieceIdx = 0;

  function step(tok) {
    actions.push(tok);
    state = reducer(state, actionFromToken(tok));
  }

  function toFastBoard(boardArr) {
    const out = new Uint8Array(N);
    for (let i = 0; i < N; i++) out[i] = boardArr[i] === 0 ? 0 : 1;
    return out;
  }

  withSeededRandom(rng, () => {
    while (state.block.shape.length === 0 && !state.gameover) {
      step("T");
    }

    while (!state.gameover && pieceIdx < pieceHorizon) {
      // Wait one slow tick if previous lock marked HIGHLIGHT_COLOUR ("white") rows
      if (state.board.includes(HIGHLIGHT_COLOUR)) {
        const ticksToSlow = state.gamespeed - (state.counter % state.gamespeed);
        for (let t = 0; t < ticksToSlow; t++) step("T");
        if (state.gameover) break;
      }

      const startY = state.block.y;
      let move;
      if (plannedMoves) {
        move = plannedMoves[pieceIdx];
      } else {
        const fastBoard = toFastBoard(state.board);
        const cands = enumeratePlacements(fastBoard, seq[pieceIdx], startY);
        const buf = new Uint8Array(N);
        let bestScore = -Infinity;
        for (const p of cands) {
          const cl = placeAndClear(fastBoard, p.offsets, p.x, p.y, buf);
          const sc = evalBaseline(buf, cl);
          if (sc > bestScore) { bestScore = sc; move = p; }
        }
      }

      if (!move) {
        const ticksToSlow = state.gamespeed - (state.counter % state.gamespeed);
        for (let t = 0; t < ticksToSlow; t++) step("T");
        break;
      }

      for (let r = 0; r < move.rot; r++) step("U");
      const dx = move.x - move.startX;
      if (dx < 0) {
        for (let k = 0; k < -dx; k++) step("L");
      } else if (dx > 0) {
        for (let k = 0; k < dx; k++) step("R");
      }
      const dy = move.y - startY;
      for (let k = 0; k < dy; k++) step("D");

      const ticksToLock = state.gamespeed - (state.counter % state.gamespeed);
      for (let t = 0; t < ticksToLock; t++) step("T");
      pieceIdx++;
    }
  });

  return { actions, finalState: state, piecesPlaced: pieceIdx };
}
