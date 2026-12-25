import * as tetrisGame from "../core/tetris/game.mjs";
import * as tetrisConst from "../core/tetris/constants.mjs";
import * as tetrisAuto from "../core/tetris/autopilot.mjs";
import {
  TETRIS_MAX_ACTIONS,
  TETRIS_START_LEVEL,
  TETRIS_TARGET_LINES,
  encodeTetrisAction,
  mulberry32,
} from "../adapter.mjs";

const SIM_RNG = () => 0;
const LOSS_SCORE = -1e9;

const ROTATIONS = [
  [],
  [{ type: "rotate", dir: 1 }],
  [{ type: "rotate", dir: 1 }, { type: "rotate", dir: 1 }],
  [{ type: "rotate", dir: -1 }],
];

function evalBoard(board, linesCleared, scoreGain, targetLinesRemaining) {
  const cols = tetrisConst.COLS;
  const rows = tetrisConst.ROWS;
  const heights = new Array(cols).fill(0);
  let holes = 0;
  let coveredCells = 0;
  let maxHeight = 0;

  for (let x = 0; x < cols; x++) {
    let top = rows;
    let blocksAbove = 0;
    for (let y = 0; y < rows; y++) {
      if (board[y][x] !== 0) {
        if (top === rows) top = y;
        blocksAbove++;
      } else if (top < rows) {
        holes++;
        coveredCells += blocksAbove;
      }
    }
    const h = rows - top;
    heights[x] = h;
    if (h > maxHeight) maxHeight = h;
  }

  let bumpiness9 = 0;
  let aggregateHeight = 0;
  let maxLeft9 = 0;
  let minLeft9 = rows;
  for (let x = 0; x < cols; x++) {
    aggregateHeight += heights[x];
    if (x < cols - 1) {
      if (heights[x] > maxLeft9) maxLeft9 = heights[x];
      if (heights[x] < minLeft9) minLeft9 = heights[x];
      if (x < cols - 2) bumpiness9 += Math.abs(heights[x] - heights[x + 1]);
    }
  }

  const rightH = heights[cols - 1];
  const buildingTetris = targetLinesRemaining >= 4 && maxLeft9 <= 14;

  // Reward keeping column 9 completely open as a dedicated Tetris well
  let wellBonus = 0;
  if (buildingTetris) {
    const wellDepth = minLeft9 - rightH;
    if (rightH === 0 && wellDepth >= 1) {
      wellBonus = 5.5 + Math.min(wellDepth, 6) * 1.4;
    } else if (wellDepth >= 2) {
      wellBonus = 2.0;
    }
  } else {
    bumpiness9 += Math.abs(heights[cols - 2] - rightH);
  }

  // Strongly favor 4-line Tetrises; penalize wasteful singles/doubles while building
  let clearBonus = 0;
  if (linesCleared === 4) {
    clearBonus = 85.0;
  } else if (linesCleared === 3) {
    clearBonus = buildingTetris ? -3.0 : 4.0;
  } else if (linesCleared === 2) {
    clearBonus = buildingTetris ? -5.0 : 1.0;
  } else if (linesCleared === 1) {
    clearBonus = buildingTetris ? -8.5 : 0.4;
  }

  // Avoid clogging column 9 unnecessarily when we still want Tetrises
  const col9Penalty = buildingTetris && rightH > 0 ? rightH * 4.5 : 0;

  return (
    clearBonus +
    scoreGain * 0.002 +
    wellBonus -
    col9Penalty -
    0.22 * aggregateHeight -
    6.8 * holes -
    0.35 * coveredCells -
    0.85 * bumpiness9 -
    (maxHeight > 14 ? (maxHeight - 14) * 5.0 : 0)
  );
}

function enumeratePlacements(state) {
  if (state.status !== "running" || !state.active) return [];
  const placements = [];
  const seen = new Set();

  for (const rotSeq of ROTATIONS) {
    let rotated = state;
    for (const a of rotSeq) rotated = tetrisGame.advanceGame(rotated, a, SIM_RNG);
    if (!rotated.active || rotated.status !== "running") continue;

    for (const dx of [-1, 1]) {
      let cur = rotated;
      const shiftActions = [];
      if (dx === -1) {
        const key = `${cur.active.rotation}:${cur.active.x}`;
        if (!seen.has(key)) {
          seen.add(key);
          const dropped = tetrisGame.advanceGame(cur, { type: "hardDrop" }, SIM_RNG);
          placements.push({
            actions: [...rotSeq, { type: "hardDrop" }],
            state: dropped,
            linesCleared: dropped.lines - state.lines,
            scoreGain: dropped.score - state.score,
          });
        }
      }
      for (let step = 0; step < 6; step++) {
        const prevX = cur.active.x;
        const next = tetrisGame.advanceGame(cur, { type: "move", dx }, SIM_RNG);
        if (!next.active || next.active.x === prevX) break;
        shiftActions.push({ type: "move", dx });
        cur = next;
        const key = `${cur.active.rotation}:${cur.active.x}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const dropped = tetrisGame.advanceGame(cur, { type: "hardDrop" }, SIM_RNG);
        placements.push({
          actions: [...rotSeq, ...shiftActions, { type: "hardDrop" }],
          state: dropped,
          linesCleared: dropped.lines - state.lines,
          scoreGain: dropped.score - state.score,
        });
      }
    }
  }
  return placements;
}

function bestOnePlyScore(state, targetLinesRemaining) {
  if (state.status !== "running" || !state.active) return LOSS_SCORE;
  const pls = enumeratePlacements(state);
  let best = LOSS_SCORE;
  for (const p of pls) {
    if (p.state.status === "gameOver") continue;
    if (p.linesCleared >= targetLinesRemaining) return 1e5 + p.scoreGain;
    const s = evalBoard(p.state.board, p.linesCleared, p.scoreGain, targetLinesRemaining - p.linesCleared);
    if (s > best) best = s;
  }
  return best;
}

function planTasMove(state, linesRemaining) {
  if (state.status !== "running" || !state.active) return [];
  const options = [{ prefix: [], base: state }];

  if (state.canHold) {
    const held = tetrisGame.advanceGame(state, { type: "hold" }, SIM_RNG);
    if (held.status === "running" && held.active) {
      if (held.active.kind !== state.active.kind || held.hold !== state.hold) {
        options.push({ prefix: [{ type: "hold" }], base: held });
      }
    }
  }

  let bestScore = LOSS_SCORE;
  let bestActions = [{ type: "hardDrop" }];

  for (const opt of options) {
    // Small preference to stash an I piece in Hold when the well isn't ready yet
    const holdI = opt.base.hold === "I" ? 1.5 : 0;
    const pls = enumeratePlacements(opt.base);
    const scored = [];
    for (const p of pls) {
      if (p.state.status === "gameOver") continue;
      if (p.linesCleared >= linesRemaining) {
        const finishScore = 1e6 + p.scoreGain;
        if (finishScore > bestScore) {
          bestScore = finishScore;
          bestActions = [...opt.prefix, ...p.actions];
        }
        continue;
      }
      const s1 = evalBoard(p.state.board, p.linesCleared, p.scoreGain, linesRemaining - p.linesCleared);
      scored.push({ p, s1 });
    }
    if (bestScore >= 1e6) continue;
    scored.sort((a, b) => b.s1 - a.s1);
    const beam = scored.slice(0, 12);

    for (const { p, s1 } of beam) {
      // Immediate Tetris is always amazing!
      const nextKind = opt.base.next[0];
      let s2 = 0;
      if (nextKind && p.state.status === "running") {
        const nextActive = {
          ...p.state,
          active: {
            kind: nextKind,
            rotation: 0,
            x: tetrisConst.SPAWN_POS[nextKind].x,
            y: tetrisConst.SPAWN_POS[nextKind].y,
          },
        };
        s2 = bestOnePlyScore(nextActive, linesRemaining - p.linesCleared);
        if (s2 <= LOSS_SCORE / 2) continue;
      }
      const total = s1 * 0.55 + s2 * 0.45 + holdI;
      if (total > bestScore) {
        bestScore = total;
        bestActions = [...opt.prefix, ...p.actions];
      }
    }
  }

  return bestActions;
}

export function solveTetris(agentId, seed, targetLines = TETRIS_TARGET_LINES) {
  const t0 = performance.now();
  const rng = mulberry32(seed);
  let state = tetrisGame.advanceGame(
    tetrisGame.initialState(TETRIS_START_LEVEL),
    { type: "start", startLevel: TETRIS_START_LEVEL },
    rng
  );
  const actions = [];

  while (state.status === "running" && state.lines < targetLines && actions.length < TETRIS_MAX_ACTIONS) {
    let plan;
    if (agentId === "baseline_noop") {
      plan = [{ type: "hardDrop" }];
    } else if (agentId === "builtin_autopilot") {
      plan = tetrisAuto.planMove(state).actions;
      if (!plan.length) plan = [{ type: "hardDrop" }];
    } else if (agentId === "tas_lookahead_hold") {
      plan = planTasMove(state, targetLines - state.lines);
      if (!plan.length) plan = [{ type: "hardDrop" }];
    } else {
      throw new Error(`Unknown tetris agent: ${agentId}`);
    }

    for (const a of plan) {
      if (state.status !== "running" || state.lines >= targetLines || actions.length >= TETRIS_MAX_ACTIONS) break;
      actions.push(encodeTetrisAction(a));
      state = tetrisGame.advanceGame(state, a, rng);
    }
  }

  return { actions, elapsedSec: (performance.now() - t0) / 1000 };
}
