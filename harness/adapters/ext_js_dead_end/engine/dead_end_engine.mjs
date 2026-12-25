// Pure headless state-transition shim extracted from arfeo/DeadEnd
// (commit bfb53a0d294fda94f32f255a8978122cfcbd11d1, MIT License).
// Faithfully mirrors src/components/Game/render.ts and src/components/Game/animations.ts
// with zero DOM, canvas, RNG, or clock dependencies.

import { GridDimensions, MapObjects, DIR_DELTA, DIR_ORDER } from "./constants.mjs";
import { levels } from "./levels.mjs";

export function getLevelById(levelId) {
  const lv = levels.find((item) => item.id === levelId);
  if (!lv) throw new Error(`Unknown DeadEnd level id: ${levelId}`);
  return lv;
}

export function createInitialState(levelId) {
  const lv = getLevelById(levelId);
  const boardMap = lv.boardMap;
  const H = GridDimensions.Height;
  const W = GridDimensions.Width;
  const stonePositions = new Array(H);
  let ballY = -1;
  let ballX = -1;
  let exitY = -1;
  let exitX = -1;

  for (let y = 0; y < H; y += 1) {
    stonePositions[y] = new Array(W);
    for (let x = 0; x < W; x += 1) {
      const c = boardMap[y][x];
      stonePositions[y][x] = (c === MapObjects.Nothing || c === MapObjects.Ball) ? 0 : c;
      if (c === MapObjects.Ball) {
        ballY = y;
        ballX = x;
      } else if (c === MapObjects.Exit) {
        exitY = y;
        exitX = x;
      }
    }
  }

  return {
    levelId,
    boardMap,
    stonePositions,
    ballY,
    ballX,
    exitY,
    exitX,
    stepsCount: 0,
    pushesCount: 0,
    bumpsCount: 0,
    solved: false,
  };
}

export function cloneState(state) {
  return {
    levelId: state.levelId,
    boardMap: state.boardMap,
    stonePositions: state.stonePositions.map((row) => row.slice()),
    ballY: state.ballY,
    ballX: state.ballX,
    exitY: state.exitY,
    exitX: state.exitX,
    stepsCount: state.stepsCount,
    pushesCount: state.pushesCount,
    bumpsCount: state.bumpsCount,
    solved: state.solved,
  };
}

// Returns { valid, moved, pushed, solved, state } matching animations.ts:
// - Out of bounds -> rejected (valid=false)
// - Next cell empty (0) or exit (2) -> ball moves; exit sets solved=true
// - Next cell non-empty (wall or stone):
//   - Behind cell (ball - dir) MUST be empty (0) for kickback windup; else rejected (valid=false)
//   - Otherwise ball hits next cell (valid=true):
//     - If next cell is stone (not wall=3), next+next cell is empty (0) and NOT exit (2),
//       and stone is regular (4) or arrow matching direction -> stone & ball both move (pushed=true)
//     - Else ball bounces back to same cell, stepsCount still increments (bumped=true)
export function applyMove(state, direction, { allowBump = true } = {}) {
  if (state.solved) {
    return { valid: false, moved: false, pushed: false, solved: true, state };
  }
  const d = DIR_DELTA[direction];
  if (!d) throw new Error(`Invalid direction: ${direction}`);
  const { dy, dx, arrow } = d;
  const H = GridDimensions.Height;
  const W = GridDimensions.Width;
  const by = state.ballY;
  const bx = state.ballX;
  const ny = by + dy;
  const nx = bx + dx;

  if (ny < 0 || ny >= H || nx < 0 || nx >= W) {
    return { valid: false, moved: false, pushed: false, solved: false, state };
  }

  const nextCell = state.stonePositions[ny][nx];
  if (nextCell === MapObjects.Nothing || nextCell === MapObjects.Exit) {
    const ns = cloneState(state);
    ns.ballY = ny;
    ns.ballX = nx;
    ns.stepsCount += 1;
    if (ns.boardMap[ny][nx] === MapObjects.Exit) {
      ns.solved = true;
    }
    return { valid: true, moved: true, pushed: false, solved: ns.solved, state: ns };
  }

  // Kickback space check from animations.ts
  const py = by - dy;
  const px = bx - dx;
  if (py < 0 || py >= H || px < 0 || px >= W || state.stonePositions[py][px] !== 0) {
    return { valid: false, moved: false, pushed: false, solved: false, state };
  }

  const nny = by + 2 * dy;
  const nnx = bx + 2 * dx;
  const isNextCellWall = state.boardMap[ny][nx] === MapObjects.Wall;
  const isMovableStone = nextCell === MapObjects.StoneRegular || nextCell === arrow;
  const inBounds2 = nny >= 0 && nny < H && nnx >= 0 && nnx < W;
  const isNextToNextEmpty = inBounds2 && state.stonePositions[nny][nnx] === 0;
  const isNextToNextExit = inBounds2 && state.boardMap[nny][nnx] === MapObjects.Exit;

  if (isMovableStone && !isNextCellWall && isNextToNextEmpty && !isNextToNextExit) {
    const ns = cloneState(state);
    ns.stonePositions[ny][nx] = 0;
    ns.stonePositions[nny][nnx] = nextCell;
    ns.ballY = ny;
    ns.ballX = nx;
    ns.stepsCount += 1;
    ns.pushesCount += 1;
    return { valid: true, moved: true, pushed: true, solved: false, state: ns };
  }

  if (!allowBump) {
    return { valid: false, moved: false, pushed: false, solved: false, state };
  }
  const ns = cloneState(state);
  ns.stepsCount += 1;
  ns.bumpsCount += 1;
  return { valid: true, moved: false, pushed: false, solved: false, state: ns };
}

export function getCanonicalBoardString(state) {
  let s = `${state.ballY},${state.ballX}|`;
  for (let y = 0; y < GridDimensions.Height; y += 1) {
    const row = state.stonePositions[y];
    for (let x = 0; x < GridDimensions.Width; x += 1) {
      const c = row[x];
      if (c >= 4) {
        s += `${y},${x}:${c};`;
      }
    }
  }
  return s;
}

export function replayActions(levelId, actions) {
  let state = createInitialState(levelId);
  for (let i = 0; i < actions.length; i += 1) {
    const res = applyMove(state, actions[i], { allowBump: true });
    if (!res.valid) {
      throw new Error(`Invalid action #${i} (${actions[i]}) on level ${levelId}`);
    }
    state = res.state;
  }
  return state;
}

export { DIR_ORDER };
