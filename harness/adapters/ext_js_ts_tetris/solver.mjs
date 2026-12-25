import { collidesAt, clearFullRows, cloneGrid, stackHeight } from "./core/board.mjs";
import { getKicks, rotationCells } from "./core/pieces.mjs";
import { isDifficultClear, scoreClear } from "./core/scoring.mjs";
import { classifyTSpin } from "./core/tspin.mjs";
import { COLS, LINES_PER_LEVEL, MAX_LEVEL, TOTAL_ROWS, VISIBLE_ROWS } from "./core/types.mjs";
import { createEnv, stepAction, PIECE_HORIZON } from "./adapter.mjs";

const SPAWN_X = Math.floor(COLS / 2) - 1;
const SPAWN_Y = VISIBLE_ROWS - 2;

function tryRotate(grid, kind, fromRot, x, y, dir) {
  const toRot = (((fromRot + dir) % 4) + 4) % 4;
  const kicks = getKicks(kind, fromRot, toRot);
  for (let i = 0; i < kicks.length; i++) {
    const k = kicks[i];
    const tx = x + k.x;
    const ty = y + k.y;
    if (!collidesAt(grid, kind, toRot, tx, ty)) {
      return { x: tx, y: ty, rot: toRot, kick: i };
    }
  }
  return null;
}

function hardDropY(grid, kind, rot, x, startY) {
  let y = startY;
  while (!collidesAt(grid, kind, rot, x, y - 1)) y--;
  return y;
}

export function enumeratePlacements(grid, kind, allowSoftDrop = true) {
  if (collidesAt(grid, kind, 0, SPAWN_X, SPAWN_Y)) return [];
  const startKey = `${SPAWN_X},${SPAWN_Y},0`;
  const visited = new Set([startKey]);
  const nodes = [[SPAWN_X, SPAWN_Y, 0, false, 0, -1, null]];
  const landings = new Map();

  let head = 0;
  const MAX_NODES = allowSoftDrop ? 700 : 120;
  while (head < nodes.length && nodes.length <= MAX_NODES) {
    const cur = nodes[head];
    const [cx, cy, crot, cLastRot, cLastKick] = cur;
    const curIdx = head++;

    const ly = hardDropY(grid, kind, crot, cx, cy);
    const cells = rotationCells(kind, crot);
    let sig = "";
    for (let i = 0; i < cells.length; i++) {
      sig += `${cx + cells[i].x},${ly + cells[i].y};`;
    }
    const tSpin = kind === "T"
      ? classifyTSpin({
          kind,
          rotation: crot,
          x: cx,
          y: ly,
          grid,
          lastActionWasRotation: cLastRot,
          lastKickIndex: cLastKick,
        })
      : "none";
    const lKey = `${tSpin}|${sig}`;
    const dist = cy - ly;
    if (!landings.has(lKey)) {
      landings.set(lKey, {
        x: cx,
        y: ly,
        rot: crot,
        tSpin,
        nodeIdx: curIdx,
        dropDist: dist,
        lastWasRot: cLastRot,
        lastKick: cLastKick,
      });
    } else if (dist > landings.get(lKey).dropDist && tSpin !== "none") {
      landings.set(lKey, {
        x: cx,
        y: ly,
        rot: crot,
        tSpin,
        nodeIdx: curIdx,
        dropDist: dist,
        lastWasRot: cLastRot,
        lastKick: cLastKick,
      });
    }

    if (!collidesAt(grid, kind, crot, cx - 1, cy)) {
      const k = `${cx - 1},${cy},${crot}`;
      if (!visited.has(k)) {
        visited.add(k);
        nodes.push([cx - 1, cy, crot, false, 0, curIdx, "L"]);
      }
    }
    if (!collidesAt(grid, kind, crot, cx + 1, cy)) {
      const k = `${cx + 1},${cy},${crot}`;
      if (!visited.has(k)) {
        visited.add(k);
        nodes.push([cx + 1, cy, crot, false, 0, curIdx, "R"]);
      }
    }
    const cw = tryRotate(grid, kind, crot, cx, cy, 1);
    if (cw) {
      const k = `${cw.x},${cw.y},${cw.rot}`;
      if (!visited.has(k)) {
        visited.add(k);
        nodes.push([cw.x, cw.y, cw.rot, true, cw.kick, curIdx, "W"]);
      }
    }
    const ccw = tryRotate(grid, kind, crot, cx, cy, -1);
    if (ccw) {
      const k = `${ccw.x},${ccw.y},${ccw.rot}`;
      if (!visited.has(k)) {
        visited.add(k);
        nodes.push([ccw.x, ccw.y, ccw.rot, true, ccw.kick, curIdx, "C"]);
      }
    }
    if (allowSoftDrop && !collidesAt(grid, kind, crot, cx, cy - 1)) {
      const k = `${cx},${cy - 1},${crot}`;
      if (!visited.has(k)) {
        visited.add(k);
        nodes.push([cx, cy - 1, crot, false, 0, curIdx, "D"]);
      }
    }
  }

  const out = [];
  for (const p of landings.values()) {
    const seq = [];
    let idx = p.nodeIdx;
    while (idx > 0) {
      seq.push(nodes[idx][6]);
      idx = nodes[idx][5];
    }
    seq.reverse();
    seq.push("H");
    let softDrops = 0;
    for (let i = 0; i < seq.length - 1; i++) if (seq[i] === "D") softDrops++;
    out.push({
      x: p.x,
      y: p.y,
      rot: p.rot,
      tSpin: p.tSpin,
      actions: seq,
      dropBonus: softDrops + p.dropDist * 2,
    });
  }
  return out;
}

export function applyPlacementSim(state, kind, p) {
  const grid = cloneGrid(state.grid);
  const cells = rotationCells(kind, p.rot);
  for (let i = 0; i < cells.length; i++) {
    const ax = p.x + cells[i].x;
    const ay = p.y + cells[i].y;
    if (ay >= 0 && ay < TOTAL_ROWS && ax >= 0 && ax < COLS) {
      grid[ay][ax] = kind;
    }
  }
  const cleared = clearFullRows(grid);
  const n = Math.min(4, cleared.length);
  let scoreGained = p.dropBonus;
  let b2bChain = state.b2bChain;
  let combo = state.combo;
  let level = state.level;
  let lines = state.lines;
  let linesAtLevelStart = state.linesAtLevelStart;
  let perfectClear = false;
  let clearType = null;

  if (cleared.length > 0) {
    clearType = n === 1 ? "single" : n === 2 ? "double" : n === 3 ? "triple" : "tetris";
    perfectClear = stackHeight(grid) < 0;
    const difficult = isDifficultClear(clearType, p.tSpin);
    const b2bActive = difficult && b2bChain > 0;
    combo = combo + 1;
    const scored = scoreClear({
      lines: n,
      clearType,
      tSpin: p.tSpin,
      b2bActive,
      level,
      combo,
      perfectClear,
    });
    scoreGained += scored.total;
    b2bChain = difficult ? b2bChain + 1 : 0;
    lines += cleared.length;
    const levelsGained = Math.floor((lines - linesAtLevelStart) / LINES_PER_LEVEL);
    const appliedLevels = Math.max(0, Math.min(levelsGained, MAX_LEVEL - level));
    if (appliedLevels > 0) {
      level += appliedLevels;
      linesAtLevelStart += appliedLevels * LINES_PER_LEVEL;
    }
  } else {
    combo = -1;
    b2bChain = 0;
    if (p.tSpin !== "none") {
      const scored = scoreClear({
        lines: 0,
        clearType: null,
        tSpin: p.tSpin,
        b2bActive: false,
        level,
        combo: 0,
        perfectClear: false,
      });
      scoreGained += scored.total;
    }
  }

  return {
    grid,
    score: state.score + scoreGained,
    scoreGained,
    lines,
    linesCleared: cleared.length,
    clearType,
    tSpin: p.tSpin,
    perfectClear,
    b2bChain,
    combo,
    level,
    linesAtLevelStart,
    tetrisesGained: state.tetrisesGained + (clearType === "tetris" ? 1 : 0),
    tSpinFullGained: state.tSpinFullGained + (p.tSpin === "full" && cleared.length > 0 ? 1 : 0),
    badClearsGained: state.badClearsGained + (cleared.length > 0 && clearType !== "tetris" && !(p.tSpin === "full") ? 1 : 0),
  };
}

function boardFeatures(grid) {
  const heights = new Array(COLS).fill(0);
  let holes = 0;
  let coveredCells = 0;
  let maxH = 0;
  let maxH9 = 0;
  let aggH9 = 0;
  let aggH = 0;

  for (let x = 0; x < COLS; x++) {
    let seen = false;
    let blocksAbove = 0;
    for (let y = TOTAL_ROWS - 1; y >= 0; y--) {
      if (grid[y][x] !== 0) {
        if (!seen) {
          heights[x] = y + 1;
          seen = true;
        }
        blocksAbove++;
      } else if (seen) {
        holes++;
        coveredCells += blocksAbove;
      }
    }
    aggH += heights[x];
    if (heights[x] > maxH) maxH = heights[x];
    if (x < COLS - 1) {
      aggH9 += heights[x];
      if (heights[x] > maxH9) maxH9 = heights[x];
    }
  }

  let bumpiness = 0;
  let bump9 = 0;
  for (let x = 0; x < COLS - 1; x++) {
    const d = Math.abs(heights[x] - heights[x + 1]);
    bumpiness += d;
    if (x < COLS - 2) bump9 += d;
  }

  // Transitions inside cols 0..8 (ignoring open right well)
  let rowTrans = 0;
  let colTrans = 0;
  for (let y = 0; y < VISIBLE_ROWS; y++) {
    let prev = true;
    for (let x = 0; x < COLS; x++) {
      const occ = grid[y][x] !== 0;
      if (occ !== prev) rowTrans++;
      prev = occ;
    }
    if (!prev) rowTrans++;
  }
  for (let x = 0; x < COLS - 1; x++) {
    let prev = true;
    for (let y = 0; y < VISIBLE_ROWS; y++) {
      const occ = grid[y][x] !== 0;
      if (occ !== prev) colTrans++;
      prev = occ;
    }
  }

  // Contiguous clean 9-wide Tetris well on col 9 starting from col9 top
  let readyWellRows = 0;
  const col9Top = heights[COLS - 1];
  for (let y = col9Top; y < VISIBLE_ROWS; y++) {
    let full9 = true;
    for (let x = 0; x < COLS - 1; x++) {
      if (grid[y][x] === 0) { full9 = false; break; }
    }
    if (full9) readyWellRows++;
    else break;
  }

  // Also count how many blocks sit inside column 9 (we want col 9 = 0!)
  let col9Height = heights[COLS - 1];

  return {
    heights,
    aggH,
    aggH9,
    maxH,
    maxH9,
    holes,
    coveredCells,
    bumpiness,
    bump9,
    rowTrans,
    colTrans,
    readyWellRows,
    col9Height,
  };
}

function evalBaseline(sim, feat) {
  return (
    sim.linesCleared * 0.76 -
    feat.aggH * 0.51 -
    feat.holes * 0.75 -
    feat.bumpiness * 0.18 -
    (feat.maxH > 15 ? (feat.maxH - 15) * 2.5 : 0)
  );
}

/**
 * Strong Tetris-Well + B2B + T-Spin Full TAS evaluator.
 * Evaluates cumulative outcomes across the 2-ply beam horizon without letting
 * tiny T-spin mini no-line points distract from B2B Tetrises!
 */
function evalTAS(sim, feat, holdIsI, rootMaxH) {
  const panic = rootMaxH >= 14 || feat.maxH >= 15;
  const critical = feat.maxH >= 17;

  let v = 0;

  // Strongly reward actual Tetrises and full T-spin line clears!
  v += sim.tetrisesGained * 95.0;
  v += sim.tSpinFullGained * 75.0;
  if (sim.perfectClear) v += 160.0;
  if (sim.b2bChain > 0) v += 18.0 + Math.min(sim.b2bChain, 8) * 3.0;

  // Discourage non-difficult line clears when stack is safe (save lines for Tetrises!)
  if (!panic) {
    v -= sim.badClearsGained * 22.0;
  } else {
    // In panic mode, clearing lines cleanly to survive is good
    v += sim.linesCleared * 6.0;
  }

  // Board cleanliness & survival
  const holePen = critical ? 28.0 : panic ? 20.0 : 14.0;
  const coverPen = critical ? 4.5 : panic ? 2.8 : 2.0;
  v -= feat.holes * holePen;
  v -= feat.coveredCells * coverPen;
  v -= feat.rowTrans * 0.7;
  v -= feat.colTrans * 1.1;

  if (panic) {
    v -= feat.bumpiness * 1.6;
    v -= feat.aggH * 1.5;
    v -= feat.maxH * 4.2;
  } else {
    // Flat 9-wide stack + completely open col 9 Tetris well!
    v -= feat.bump9 * 2.1;
    v -= feat.col9Height * 8.0;
    v += Math.min(feat.readyWellRows, 10) * 6.0;
    // Slight preference to keep stack around height 6-11 for easy Tetris loading
    if (feat.maxH9 > 12) v -= (feat.maxH9 - 12) * 5.0;
    else v -= feat.maxH9 * 0.35;
    // Keeping an I-piece in hold while building a well is HUGE!
    if (holdIsI) v += 14.0;
  }

  return v;
}

export function solveBaseline(seed, pieceHorizon = PIECE_HORIZON, startLevel = 1) {
  const t0 = Date.now();
  const env = createEnv(seed, startLevel);
  const actions = [];
  const e = env.engine;

  while (e.phase === "playing" && e.stats.pieces < pieceHorizon) {
    const kind = e.active.kind;
    const placements = enumeratePlacements(e.grid, kind, false);
    if (placements.length === 0) break;

    const baseState = {
      grid: e.grid,
      score: e.score,
      lines: e.lines,
      level: e.level,
      combo: e.combo,
      b2bChain: 0,
      linesAtLevelStart: e.linesAtLevelStart,
      tetrisesGained: 0,
      tSpinFullGained: 0,
      badClearsGained: 0,
    };

    let best = null;
    let bestScore = -Infinity;
    for (const p of placements) {
      const sim = applyPlacementSim(baseState, kind, p);
      const feat = boardFeatures(sim.grid);
      const s = evalBaseline(sim, feat);
      if (s > bestScore) {
        bestScore = s;
        best = p;
      }
    }

    for (const tok of best.actions) {
      if (e.phase !== "playing" || e.stats.pieces >= pieceHorizon) break;
      stepAction(env, tok);
      actions.push(tok);
    }
  }

  return { actions, elapsedMs: Date.now() - t0 };
}

export function solveTAS(seed, pieceHorizon = PIECE_HORIZON, startLevel = 1, beamWidth = 14) {
  const t0 = Date.now();
  const env = createEnv(seed, startLevel);
  const actions = [];
  const e = env.engine;
  let trackedB2B = 0;

  while (e.phase === "playing" && e.stats.pieces < pieceHorizon) {
    const curKind = e.active.kind;
    const holdKind = e.holdKind;
    const canHold = e.canHold;
    const queue = e.peekNext(3);
    const next0 = queue[0];
    const next1 = queue[1];

    const rootFeat = boardFeatures(e.grid);
    const rootState = {
      grid: e.grid,
      score: e.score,
      lines: e.lines,
      level: e.level,
      combo: e.combo,
      b2bChain: trackedB2B,
      linesAtLevelStart: e.linesAtLevelStart,
      tetrisesGained: 0,
      tSpinFullGained: 0,
      badClearsGained: 0,
    };

    const ply1 = [];
    const curPlacements = enumeratePlacements(e.grid, curKind, true);
    for (const p of curPlacements) {
      const sim = applyPlacementSim(rootState, curKind, p);
      const feat = boardFeatures(sim.grid);
      const h = evalTAS(sim, feat, holdKind === "I", rootFeat.maxH);
      ply1.push({
        useHold: false,
        firstActions: p.actions,
        sim,
        h,
        nextKind: next0,
        newHold: holdKind,
      });
    }

    if (canHold) {
      const swappedKind = holdKind !== null ? holdKind : next0;
      const swappedNext = holdKind !== null ? next0 : next1;
      const newHold = curKind;
      if (swappedKind && swappedKind !== curKind) {
        const holdPlacements = enumeratePlacements(e.grid, swappedKind, true);
        for (const p of holdPlacements) {
          const sim = applyPlacementSim(rootState, swappedKind, p);
          const feat = boardFeatures(sim.grid);
          const h = evalTAS(sim, feat, newHold === "I", rootFeat.maxH);
          ply1.push({
            useHold: true,
            firstActions: ["K", ...p.actions],
            sim,
            h,
            nextKind: swappedNext,
            newHold,
          });
        }
      }
    }

    if (ply1.length === 0) break;

    ply1.sort((a, b) => b.h - a.h);
    const beam = ply1.slice(0, beamWidth);

    let bestCand = beam[0];
    let bestTotal = -Infinity;
    const doLookahead = e.stats.pieces + 1 < pieceHorizon;

    for (const cand of beam) {
      if (!doLookahead || !cand.nextKind) {
        if (cand.h > bestTotal) {
          bestTotal = cand.h;
          bestCand = cand;
        }
        continue;
      }
      const p2List = enumeratePlacements(cand.sim.grid, cand.nextKind, false);
      if (p2List.length === 0) {
        const val = cand.h - 2000;
        if (val > bestTotal) {
          bestTotal = val;
          bestCand = cand;
        }
        continue;
      }
      let bestP2 = -Infinity;
      for (const p2 of p2List) {
        const sim2 = applyPlacementSim(cand.sim, cand.nextKind, p2);
        const feat2 = boardFeatures(sim2.grid);
        const h2 = evalTAS(sim2, feat2, cand.newHold === "I", rootFeat.maxH);
        if (h2 > bestP2) bestP2 = h2;
      }
      if (bestP2 > bestTotal) {
        bestTotal = bestP2;
        bestCand = cand;
      }
    }

    trackedB2B = bestCand.sim.b2bChain;

    for (const tok of bestCand.firstActions) {
      if (e.phase !== "playing" || e.stats.pieces >= pieceHorizon) break;
      stepAction(env, tok);
      actions.push(tok);
    }
  }

  return { actions, elapsedMs: Date.now() - t0 };
}
