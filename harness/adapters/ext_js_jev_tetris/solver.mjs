// Baseline and 2-ply beam-search Dellacherie/tuned TAS solvers for pinebit/jev-tetris.
import {
  WIDTH,
  HEIGHT,
  JevTetrisAdapter,
  applyMove,
  collides,
  dropPosition,
  lockPiece,
  clearRows,
  pieceCells,
  spawn,
  gravityInterval,
} from "./adapter.mjs";

// Fast board feature extraction (Pierre Dellacherie + Tetris Sprint/Score extensions)
export function evaluateBoard(board, locked, landingPiece, movesLen, mode = "sprint40", linesSoFar = 0) {
  const fullRows = locked.fullRows;
  const linesCleared = fullRows.length;
  const after = linesCleared > 0 ? clearRows(locked.board, fullRows) : locked.board;

  // Landing height (from bottom)
  const cells = pieceCells(landingPiece);
  let minR = HEIGHT;
  let maxR = -1;
  let erodedPieceCells = 0;
  const fullSet = new Set(fullRows);
  for (const [r] of cells) {
    if (r < minR) minR = r;
    if (r > maxR) maxR = r;
    if (fullSet.has(r)) erodedPieceCells += 1;
  }
  const landingHeight = HEIGHT - (minR + maxR) / 2;
  const erodedMetric = linesCleared * erodedPieceCells;

  // Row transitions
  let rowTransitions = 0;
  for (let r = 0; r < HEIGHT; r++) {
    let prev = 1; // left wall counts as filled
    for (let c = 0; c < WIDTH; c++) {
      const cur = after[r][c] !== null ? 1 : 0;
      if (cur !== prev) rowTransitions += 1;
      prev = cur;
    }
    if (prev === 0) rowTransitions += 1; // right wall
  }

  // Column transitions, holes, column heights
  let colTransitions = 0;
  let holes = 0;
  const heights = Array(WIDTH).fill(0);
  for (let c = 0; c < WIDTH; c++) {
    let prev = 1; // ceiling/floor boundary: check standard bottom wall
    let seenBlock = false;
    for (let r = 0; r < HEIGHT; r++) {
      const filled = after[r][c] !== null;
      if (filled) {
        if (!seenBlock) {
          seenBlock = true;
          heights[c] = HEIGHT - r;
        }
      } else if (seenBlock) {
        holes += 1;
      }
      const cur = filled ? 1 : 0;
      if (r > 0 && cur !== prev) colTransitions += 1;
      prev = cur;
    }
    if (prev === 0) colTransitions += 1; // floor wall
  }

  // Well sums (cumulative sum 1+2+...+d)
  let wells = 0;
  let deepestRightWell = 0;
  for (let c = 0; c < WIDTH; c++) {
    let depth = 0;
    for (let r = 0; r < HEIGHT; r++) {
      if (after[r][c] === null) {
        const leftFilled = c === 0 || after[r][c - 1] !== null;
        const rightFilled = c === WIDTH - 1 || after[r][c + 1] !== null;
        if (leftFilled && rightFilled) {
          depth += 1;
          wells += depth;
        } else {
          depth = 0;
        }
      } else {
        depth = 0;
      }
    }
    if (c === WIDTH - 1) deepestRightWell = depth;
  }

  let bumpiness = 0;
  let maxHeight = 0;
  let sumHeight = 0;
  for (let c = 0; c < WIDTH; c++) {
    if (heights[c] > maxHeight) maxHeight = heights[c];
    sumHeight += heights[c];
    if (c > 0) bumpiness += Math.abs(heights[c] - heights[c - 1]);
  }

  if (mode === "sprint40") {
    // Tuned Pierre Dellacherie + Sprint speed bias
    const remaining = Math.max(0, 40 - linesSoFar);
    const finishBonus = linesCleared >= remaining && remaining > 0 ? 50000 : 0;
    const clearBonus =
      linesCleared === 4 ? 12.0 :
      linesCleared === 3 ? 6.5 :
      linesCleared === 2 ? 3.5 :
      linesCleared === 1 ? 1.5 : 0;
    return {
      after,
      maxHeight,
      holes,
      linesCleared,
      score:
        finishBonus +
        -4.500158825082766 * landingHeight +
        3.4181268101392694 * erodedMetric +
        clearBonus -
        3.2178882868487753 * rowTransitions -
        9.348695305445199 * colTransitions -
        7.899265427351652 * holes -
        3.3855972247263626 * wells -
        0.5 * bumpiness -
        0.25 * movesLen, // prefer fewer ticks for fast 40L sprint
    };
  }

  // High-score marathon mode: favor Tetrises strongly when stack is safe,
  // pivot to aggressive survival/downstack when stack is high.
  const danger = maxHeight >= 11;
  const tetrisLineBonus = danger
    ? (linesCleared === 4 ? 40 : linesCleared === 3 ? 18 : linesCleared === 2 ? 8 : linesCleared === 1 ? 3 : 0)
    : (linesCleared === 4 ? 140 : linesCleared === 3 ? 16 : linesCleared === 2 ? -6 : linesCleared === 1 ? -14 : 0);
  const wellTerm = danger ? -4.0 * wells : -2.6 * wells + Math.min(4, deepestRightWell) * 1.2;

  return {
    after,
    maxHeight,
    holes,
    linesCleared,
    score:
      tetrisLineBonus -
      3.8 * landingHeight +
      2.2 * erodedMetric -
      3.1 * rowTransitions -
      8.8 * colTransitions -
      11.5 * holes +
      wellTerm -
      0.85 * bumpiness -
      (danger ? 1.2 * maxHeight : 0.15 * maxHeight),
  };
}

// Enumerate reachable placements accounting for exact fixed-dt gravity ticks
function enumerateWithGravity(board, startPiece, gravInterval, gravCounterStart = 0) {
  if (collides(board, startPiece)) return [];
  const byKey = new Map();

  for (let rotations = 0; rotations < 4; rotations++) {
    for (let shift = -WIDTH; shift <= WIDTH; shift++) {
      const moves = [];
      for (let i = 0; i < rotations; i++) moves.push("rotate");
      for (let i = 0; i < Math.abs(shift); i++) moves.push(shift < 0 ? "left" : "right");

      let p = startPiece;
      let gc = gravCounterStart;
      let valid = true;
      let lockedEarly = false;

      for (const m of moves) {
        const cand = applyMove(p, m);
        if (collides(board, cand)) {
          valid = false;
          break;
        }
        p = cand;
        gc += 1;
        if (gc >= gravInterval) {
          gc = 0;
          const down = applyMove(p, "down");
          if (!collides(board, down)) {
            p = down;
          } else {
            lockedEarly = true;
            break;
          }
        }
      }
      if (!valid || lockedEarly) continue;

      const landed = dropPosition(board, p);
      const locked = lockPiece(board, landed);
      if (!locked) continue;

      const cells = pieceCells(landed);
      const key = cells.map(([r, c]) => `${r},${c}`).sort().join(";");
      const fullMoves = [...moves, "drop"];
      const prev = byKey.get(key);
      if (!prev || fullMoves.length < prev.moves.length) {
        byKey.set(key, { piece: landed, moves: fullMoves, locked });
      }
    }
  }
  return [...byKey.values()];
}

function chooseBestMoves2Ply(adapter, mode = "sprint40", beamWidth = 10) {
  const level = 1 + Math.floor(adapter.lines / 10);
  const gInt = gravityInterval(level);
  const cands1 = enumerateWithGravity(adapter.board, adapter.piece, gInt, adapter.gravityCounter);
  if (cands1.length === 0) return ["drop"];

  const scored1 = [];
  for (const c1 of cands1) {
    const ev1 = evaluateBoard(adapter.board, c1.locked, c1.piece, c1.moves.length, mode, adapter.lines);
    // Immediate sprint finish short-circuit
    if (mode === "sprint40" && adapter.lines + ev1.linesCleared >= 40) {
      scored1.push({ c1, total: ev1.score + 100000 });
    } else {
      scored1.push({ c1, ev1, total: ev1.score });
    }
  }
  scored1.sort((a, b) => b.total - a.total);

  // If immediate sprint win exists, pick shortest move sequence among winners
  if (mode === "sprint40" && scored1[0].total >= 90000) {
    const winners = scored1.filter((x) => x.total >= 90000);
    winners.sort((a, b) => a.c1.moves.length - b.c1.moves.length);
    return winners[0].c1.moves;
  }

  const beam = scored1.slice(0, beamWidth);
  const nextType = adapter.nextType;
  const nextSpawn = spawn(nextType);

  let bestMoves = beam[0].c1.moves;
  let bestCombined = -Infinity;

  for (const item of beam) {
    const { c1, ev1 } = item;
    const nextLines = adapter.lines + ev1.linesCleared;
    const nextLevel = 1 + Math.floor(nextLines / 10);
    const nextGInt = gravityInterval(nextLevel);
    const cands2 = enumerateWithGravity(ev1.after, nextSpawn, nextGInt, 0);

    if (cands2.length === 0) {
      const combined = ev1.score - 5000;
      if (combined > bestCombined) {
        bestCombined = combined;
        bestMoves = c1.moves;
      }
      continue;
    }

    let best2 = -Infinity;
    for (const c2 of cands2) {
      const ev2 = evaluateBoard(ev1.after, c2.locked, c2.piece, c2.moves.length, mode, nextLines);
      if (ev2.score > best2) best2 = ev2.score;
    }

    // Weight immediate + lookahead cleanly (higher weight on immediate lines in marathon)
    const lookaheadBonus = ev1.linesCleared === 4 && mode === "marathon" ? 80 : 0;
    const combined = 0.35 * ev1.score + 0.65 * best2 + lookaheadBonus;
    if (combined > bestCombined) {
      bestCombined = combined;
      bestMoves = c1.moves;
    }
  }

  return bestMoves;
}

export function runBaselineNoop(seed, options = {}, maxTicks = 6000) {
  const adapter = new JevTetrisAdapter(seed, options);
  while (!adapter.gameOver && adapter.tick < maxTicks) {
    adapter.step("noop");
  }
  return { actions: adapter.actions, summary: adapter.summary() };
}

export function runBaselineGreedyDrop(seed, options = {}, maxTicks = 6000) {
  const adapter = new JevTetrisAdapter(seed, options);
  while (!adapter.gameOver && adapter.tick < maxTicks) {
    adapter.step("drop");
  }
  return { actions: adapter.actions, summary: adapter.summary() };
}

export function runBeam2Sprint40(seed, maxTicks = 6000, beamWidth = 10) {
  const adapter = new JevTetrisAdapter(seed, { mode: "sprint40", targetLines: 40 });
  while (!adapter.gameOver && adapter.tick < maxTicks) {
    const moves = chooseBestMoves2Ply(adapter, "sprint40", beamWidth);
    for (const m of moves) {
      if (adapter.gameOver || adapter.tick >= maxTicks) break;
      adapter.step(m);
    }
  }
  return { actions: adapter.actions, summary: adapter.summary() };
}

export function runBeam2HighScore(seed, maxTicks = 6000, beamWidth = 12) {
  const adapter = new JevTetrisAdapter(seed, { mode: "marathon", targetLines: 0 });
  while (!adapter.gameOver && adapter.tick < maxTicks) {
    const moves = chooseBestMoves2Ply(adapter, "marathon", beamWidth);
    for (const m of moves) {
      if (adapter.gameOver || adapter.tick >= maxTicks) break;
      adapter.step(m);
    }
  }
  return { actions: adapter.actions, summary: adapter.summary() };
}
