import { makeMulberry32, encodeAction, START_LEVEL, PIECE_CAP } from './adapter.mjs';

const SIM_RNG = () => 0;
const LOSS_SCORE = -1e12;

const ROTATIONS = [
  [],
  [{ type: 'rotate', dir: 1 }],
  [{ type: 'rotate', dir: 1 }, { type: 'rotate', dir: 1 }],
  [{ type: 'rotate', dir: -1 }],
];

function extractFeatures(board, cols, rows) {
  const heights = new Int32Array(cols);
  let holes = 0;
  let holeDepth = 0;
  let rowTransitions = 0;
  let colTransitions = 0;
  let maxH = 0;
  let maxBodyH = 0;

  for (let x = 0; x < cols; x++) {
    let seenBlock = false;
    let blocksAbove = 0;
    let top = rows;
    for (let y = 0; y < rows; y++) {
      const filled = board[y][x] !== 0;
      if (filled) {
        if (!seenBlock) {
          top = y;
          seenBlock = true;
        }
        blocksAbove++;
      } else if (seenBlock) {
        holes++;
        holeDepth += blocksAbove;
      }
    }
    const h = rows - top;
    heights[x] = h;
    if (h > maxH) maxH = h;
    if (x < cols - 1 && h > maxBodyH) maxBodyH = h;
  }

  for (let y = 0; y < rows; y++) {
    let prev = 1; // left wall
    for (let x = 0; x < cols; x++) {
      const cur = board[y][x] !== 0 ? 1 : 0;
      if (cur !== prev) rowTransitions++;
      prev = cur;
    }
    if (prev === 0) rowTransitions++; // right wall
  }

  for (let x = 0; x < cols; x++) {
    let prev = 0;
    for (let y = 0; y < rows; y++) {
      const cur = board[y][x] !== 0 ? 1 : 0;
      if (cur !== prev) colTransitions++;
      prev = cur;
    }
    if (prev === 0) colTransitions++; // floor
  }

  let bodyHeight = 0;
  let aggHeight = 0;
  let bumpAll = 0;
  let bumpNoWell = 0;
  let nonWellWells = 0;
  for (let x = 0; x < cols; x++) {
    aggHeight += heights[x];
    if (x < cols - 1) bodyHeight += heights[x];
    if (x < cols - 1) bumpAll += Math.abs(heights[x] - heights[x + 1]);
    if (x < cols - 2) bumpNoWell += Math.abs(heights[x] - heights[x + 1]);
    if (x < cols - 1) {
      const left = x === 0 ? rows : heights[x - 1];
      const right = heights[x + 1];
      const depth = Math.min(left, right) - heights[x];
      if (depth >= 2) nonWellWells += (depth * (depth + 1)) / 2;
    }
  }

  const wellColH = heights[cols - 1];
  let readyWellRows = 0;
  const wellTop = rows - wellColH;
  for (let y = wellTop - 1; y >= 0; y--) {
    let solid = true;
    for (let x = 0; x < cols - 1; x++) {
      if (board[y][x] === 0) {
        solid = false;
        break;
      }
    }
    if (solid && board[y][cols - 1] === 0) readyWellRows++;
    else break;
  }

  // Count total complete rows in cols 0..8 where col 9 is empty (even if interrupted)
  let totalReadyRows = 0;
  for (let y = wellTop - 1; y >= 0; y--) {
    let filled = 0;
    for (let x = 0; x < cols - 1; x++) {
      if (board[y][x] !== 0) filled++;
    }
    if (filled === cols - 1 && board[y][cols - 1] === 0) totalReadyRows++;
  }

  return {
    heights,
    aggHeight,
    bodyHeight,
    maxH,
    maxBodyH,
    holes,
    holeDepth,
    rowTransitions,
    colTransitions,
    bumpAll,
    bumpNoWell,
    nonWellWells,
    wellColH,
    readyWellRows,
    totalReadyRows,
  };
}

function evaluateBoard(board, cleared, scoreDelta, level, cols, rows, prevHold, nextHold) {
  const f = extractFeatures(board, cols, rows);
  const danger = f.maxH >= 15 || f.holes >= 2;
  const critical = f.maxH >= 17;

  let val = 0;
  if (!danger) {
    if (cleared === 4) {
      val += 120.0 + 0.02 * scoreDelta;
    } else if (cleared === 3) {
      val += -14.0;
    } else if (cleared === 2) {
      val += -18.0;
    } else if (cleared === 1) {
      val += -22.0;
    }

    // Strongly preserve clean right-edge well (col 9) for 4-line Tetrises
    val += -18.0 * f.wellColH;
    val += 4.2 * Math.min(f.readyWellRows, 8);
    val += 1.6 * Math.min(f.totalReadyRows, 8);

    // Keep body (cols 0..8) flat, solid, and hole-free
    val += -0.10 * f.bodyHeight;
    val += -0.35 * Math.max(0, f.maxBodyH - 8);
    val += -12.5 * f.holes;
    val += -1.3 * f.holeDepth;
    val += -0.42 * f.rowTransitions;
    val += -0.75 * f.colTransitions;
    val += -0.55 * f.bumpNoWell;
    val += -2.4 * f.nonWellWells;

    // Value banking an I-piece in hold when stacking for Tetrises
    if (nextHold === 'I') val += 5.5;
    if (prevHold === 'I' && nextHold !== 'I' && cleared < 4) val -= 3.5;
  } else {
    // Survival mode: flatten and eliminate holes
    if (cleared === 4) val += 140.0;
    else if (cleared === 3) val += 22.0;
    else if (cleared === 2) val += 12.0;
    else if (cleared === 1) val += 5.0;

    val += -0.85 * f.aggHeight;
    val += (critical ? -4.0 : -1.8) * f.maxH;
    val += -14.0 * f.holes;
    val += -1.5 * f.holeDepth;
    val += -0.85 * f.rowTransitions;
    val += -1.25 * f.colTransitions;
    val += -0.85 * f.bumpAll;
    val += -2.0 * f.nonWellWells;
  }

  return val;
}

function enumeratePlacements(logic, state, includeHold = true) {
  const results = [];
  const cols = logic.COLS;

  function scanFromState(baseState, prefixActions) {
    if (baseState.status !== 'running' || !baseState.active) return;
    const seen = new Set();
    const rotList = baseState.active.kind === 'O' ? [[]] : ROTATIONS;

    for (const rotation of rotList) {
      let rotated = baseState;
      for (const a of rotation) rotated = logic.advanceGame(rotated, a, SIM_RNG);
      if (!rotated.active) continue;

      for (const dir of [-1, 1]) {
        let moved = rotated;
        const shifts = [];
        for (let step = 0; step <= cols; step++) {
          if (step > 0) {
            const next = logic.advanceGame(moved, { type: 'move', dx: dir }, SIM_RNG);
            if (!next.active || next.active.x === moved.active.x) break;
            moved = next;
            shifts.push({ type: 'move', dx: dir });
          }
          const p = moved.active;
          if (!p) break;
          const key = `${p.rotation}:${p.x}`;
          if (seen.has(key)) continue;
          seen.add(key);

          const dropped = logic.advanceGame(moved, { type: 'hardDrop' }, SIM_RNG);
          if (dropped.status === 'gameOver') continue;
          const cleared = dropped.lines - baseState.lines;
          const scoreDelta = dropped.score - baseState.score;
          const hVal = evaluateBoard(
            dropped.board,
            cleared,
            scoreDelta,
            baseState.level,
            logic.COLS,
            logic.ROWS,
            state.hold,
            dropped.hold,
          );
          results.push({
            actions: [...prefixActions, ...rotation, ...shifts, { type: 'hardDrop' }],
            state: dropped,
            cleared,
            scoreDelta,
            heuristic: hVal,
          });
        }
      }
    }
  }

  scanFromState(state, []);

  if (includeHold && state.canHold) {
    const held = logic.advanceGame(state, { type: 'hold' }, SIM_RNG);
    if (held.status === 'running' && held.active && held.active.kind !== state.active?.kind) {
      scanFromState(held, [{ type: 'hold' }]);
    }
  }

  return results;
}

export function planTasBeamMove(logic, state, beamWidth = 10) {
  if (state.status !== 'running' || !state.active) return [];

  const ply1 = enumeratePlacements(logic, state, true);
  if (ply1.length === 0) return [{ type: 'hardDrop' }];

  ply1.sort((a, b) => b.heuristic - a.heuristic);
  const beam = ply1.slice(0, beamWidth);

  let best = beam[0];
  let bestCombined = -Infinity;

  for (const cand of beam) {
    const ply2 = enumeratePlacements(logic, cand.state, true);
    let bestPly2 = LOSS_SCORE;
    if (ply2.length > 0) {
      for (const c2 of ply2) {
        const total = 0.25 * cand.heuristic + c2.heuristic;
        if (total > bestPly2) bestPly2 = total;
      }
    }
    if (bestPly2 > bestCombined) {
      bestCombined = bestPly2;
      best = cand;
    }
  }

  return best.actions;
}

export function runAgent(logic, agentId, seed, pieceCap = PIECE_CAP, startLevel = START_LEVEL) {
  const rng = makeMulberry32(seed);
  let state = logic.advanceGame(logic.initialState(startLevel), { type: 'start', startLevel }, rng);
  const actions = [];
  let piecesLocked = 0;
  const lineClears = { 1: 0, 2: 0, 3: 0, 4: 0 };

  while (state.status === 'running' && piecesLocked < pieceCap) {
    let plan;
    if (agentId === 'baseline_autopilot_1ply') {
      plan = logic.autopilot.planMove(state).actions;
    } else if (agentId === 'tas_beam_hold_well_v1') {
      plan = planTasBeamMove(logic, state, 10);
    } else {
      throw new Error(`Unknown agentId: ${agentId}`);
    }

    if (!plan || plan.length === 0) break;

    for (const act of plan) {
      if (state.status !== 'running') break;
      const prevLines = state.lines;
      state = logic.advanceGame(state, act, rng);
      actions.push(encodeAction(act));
      if (act.type === 'hardDrop') {
        piecesLocked++;
        const dl = state.lines - prevLines;
        if (dl >= 1 && dl <= 4) lineClears[dl]++;
      }
    }
  }

  const endReason = state.status === 'gameOver' ? 'game_over' : 'piece_cap';
  const solved = state.status === 'running' && piecesLocked >= pieceCap;
  return { state, actions, piecesLocked, lineClears, endReason, solved };
}
