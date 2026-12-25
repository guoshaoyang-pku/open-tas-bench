import crypto from "node:crypto";
import { cloneDeep } from "./lodash_shim.mjs";

export const GameStatusConstant = Object.freeze({
  RUNNING: 0,
  WIN: 1,
});

export const MoveTypeConstant = Object.freeze({
  UP: 0,
  RIGHT: 1,
  DOWN: 2,
  LEFT: 3,
});

export const ACTION_TO_MOVE = Object.freeze({
  U: MoveTypeConstant.UP,
  R: MoveTypeConstant.RIGHT,
  D: MoveTypeConstant.DOWN,
  L: MoveTypeConstant.LEFT,
});

export const MOVE_TO_ACTION = Object.freeze({
  [MoveTypeConstant.UP]: "U",
  [MoveTypeConstant.RIGHT]: "R",
  [MoveTypeConstant.DOWN]: "D",
  [MoveTypeConstant.LEFT]: "L",
});

export class Grid {
  constructor(height, width, border, boxPoints, targetPoints, playerPoint, space, uspace) {
    this.height = height;
    this.width = width;
    this.border = border;
    this.boxPoints = boxPoints;
    this.targetPoints = targetPoints;
    this.playerPoint = playerPoint;
    this.space = space;
    this.uspace = uspace;
  }
  getBoxPoints() { return this.boxPoints; }
  getPlayerPoint() { return this.playerPoint; }
  getTargetPoints() { return this.targetPoints; }
  getBorder() { return this.border; }
  getHeight() { return this.height; }
  getWidth() { return this.width; }
  getSpace() { return this.space; }
  getUspace() { return this.uspace; }
  setPlayerPoint(p) { this.playerPoint = p; }
  setBoxPoints(ps) { this.boxPoints = ps; }
}

export class Checkpoint {
  constructor(boxPoints, playerPoint, status, moveNum) {
    this.boxPoints = boxPoints;
    this.playerPoint = playerPoint;
    this.status = status;
    this.moveNum = moveNum;
  }
  getBoxPoints() { return this.boxPoints; }
  getPlayerPoint() { return this.playerPoint; }
  getStatus() { return this.status; }
  getMoveNum() { return this.moveNum; }
}

export class SingleTracer {
  constructor() {
    this.history = null;
    this.initCkpt = null;
  }
  undo() {
    const h = this.history;
    this.history = null;
    return h;
  }
  redo() { return this.initCkpt; }
  resetHistory() { this.history = null; }
  setInit(boxPoints, playerPoint, status, moveNum) {
    this.initCkpt = new Checkpoint(boxPoints, playerPoint, status, moveNum);
  }
  record(boxPoints, playerPoint, status, moveNum) {
    this.history = new Checkpoint(boxPoints, playerPoint, status, moveNum);
  }
}

export function loadGridFromString(gridStrRaw) {
  const gridStr = gridStrRaw.trim();
  let height = 0;
  let width = 0;
  const border = new Set();
  const boxPoints = new Set();
  const targetPoints = new Set();
  const space = new Set();
  const uspace = new Set();
  let playerPoint = -1;

  let i = -1;
  for (const c of gridStr) {
    if (c === " ") continue;
    if (c === "\n") {
      height++;
      if (width === 0) width = i + 1;
      continue;
    }
    if (c === "\r") continue;
    i++;
    if (c === "B") {
      boxPoints.add(i);
      space.add(i);
    } else if (c === "@") {
      targetPoints.add(i);
    } else if (c === "1") {
      playerPoint = i;
      space.add(i);
    } else if (c === "x") {
      border.add(i);
    } else if (c === "+") {
      space.add(i);
    } else if (c === "-") {
      uspace.add(i);
    } else {
      throw new Error(`Unsupported CH3COCOOH/sokoban token: ${JSON.stringify(c)}`);
    }
  }
  height++;
  if (playerPoint < 0) throw new Error("Missing player token \"1\"");
  if (boxPoints.size !== targetPoints.size) {
    throw new Error(`Box/target mismatch: ${boxPoints.size} boxes vs ${targetPoints.size} targets`);
  }
  if (height * width !== i + 1) {
    throw new Error(`Non-rectangular grid: ${height}x${width} != ${i + 1}`);
  }
  return new Grid(height, width, border, boxPoints, targetPoints, playerPoint, space, uspace);
}

export class Game {
  constructor(level) {
    this.grid = loadGridFromString(level.raw);
    this.moveNum = 0;
    this.status = GameStatusConstant.RUNNING;
    this.tracer = new SingleTracer();
    this.tracer.setInit(
      cloneDeep(this.grid.getBoxPoints()),
      cloneDeep(this.grid.getPlayerPoint()),
      this.status,
      this.moveNum,
    );
    this.levelId = level.id;
  }

  move(type) {
    if (this.status !== GameStatusConstant.RUNNING) return false;
    const w = this.grid.getWidth();
    const h = this.grid.getHeight();
    let newPoint = this.grid.getPlayerPoint();
    if (type === MoveTypeConstant.UP) {
      if (newPoint < w) return false;
      newPoint -= w;
    } else if (type === MoveTypeConstant.DOWN) {
      if (newPoint >= w * (h - 1)) return false;
      newPoint += w;
    } else if (type === MoveTypeConstant.LEFT) {
      if (newPoint % w === 0) return false;
      newPoint -= 1;
    } else if (type === MoveTypeConstant.RIGHT) {
      if (newPoint % w === w - 1) return false;
      newPoint += 1;
    } else {
      return false;
    }

    if (this.grid.getBorder().has(newPoint)) return false;

    let newBoxPoint = -1;
    if (this.grid.getBoxPoints().has(newPoint)) {
      if (type === MoveTypeConstant.UP) {
        if (newPoint < w) return false;
        newBoxPoint = newPoint - w;
      } else if (type === MoveTypeConstant.DOWN) {
        if (newPoint >= w * (h - 1)) return false;
        newBoxPoint = newPoint + w;
      } else if (type === MoveTypeConstant.LEFT) {
        if (newPoint % w === 0) return false;
        newBoxPoint = newPoint - 1;
      } else if (type === MoveTypeConstant.RIGHT) {
        if (newPoint % w === w - 1) return false;
        newBoxPoint = newPoint + 1;
      }
    }

    if (this.grid.getBorder().has(newBoxPoint)) return false;
    if (this.grid.getBoxPoints().has(newBoxPoint)) return false;

    this.tracer.record(
      cloneDeep(this.grid.getBoxPoints()),
      cloneDeep(this.grid.getPlayerPoint()),
      this.status,
      this.moveNum,
    );

    if (newBoxPoint !== -1) {
      const boxSet = this.grid.getBoxPoints();
      boxSet.delete(newPoint);
      boxSet.add(newBoxPoint);
    }
    this.grid.setPlayerPoint(newPoint);
    if (this.isWin()) this.status = GameStatusConstant.WIN;
    this.moveNum++;
    return true;
  }

  isWin() {
    for (const point of this.grid.getBoxPoints()) {
      if (!this.grid.getTargetPoints().has(point)) return false;
    }
    return true;
  }

  countBoxesOnGoal() {
    let c = 0;
    for (const point of this.grid.getBoxPoints()) {
      if (this.grid.getTargetPoints().has(point)) c++;
    }
    return c;
  }

  undo() {
    if (this.moveNum === 0 || this.status !== GameStatusConstant.RUNNING) return;
    const ckpt = this.tracer.undo();
    if (!ckpt) return;
    this.moveNum = ckpt.getMoveNum();
    this.status = ckpt.getStatus();
    this.grid.setPlayerPoint(ckpt.getPlayerPoint());
    this.grid.setBoxPoints(ckpt.getBoxPoints());
  }

  redo() {
    const ckpt = this.tracer.redo();
    if (!ckpt) return;
    this.moveNum = ckpt.getMoveNum();
    this.status = ckpt.getStatus();
    this.grid.setBoxPoints(cloneDeep(ckpt.getBoxPoints()));
    this.grid.setPlayerPoint(ckpt.getPlayerPoint());
    this.tracer.resetHistory();
  }

  getGrid() { return this.grid; }
  getStatus() { return this.status; }
  getMoveNum() { return this.moveNum; }
}

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str, "utf8").digest("hex");
}

export function canonicalSerialize(boxPoints, playerPoint) {
  const sorted = Array.from(boxPoints).sort((a, b) => a - b);
  return `${sorted.join(",")}|${playerPoint}`;
}

// Demonstrates upstream src/backend/solver.ts lexicographical sort bug
export function upstreamLexSerialize(boxPoints, playerPoint) {
  return `${Array.from(boxPoints).sort().join(",")},${playerPoint}`;
}

export function runActions(level, actions) {
  const game = new Game(level);
  let pushes = 0;
  let blockedMoves = 0;
  const trace = [];
  trace.push(canonicalSerialize(game.getGrid().getBoxPoints(), game.getGrid().getPlayerPoint()));

  for (const act of actions) {
    const moveType = ACTION_TO_MOVE[act];
    if (moveType === undefined) {
      throw new Error(`Invalid action code: ${act}`);
    }
    const prevBoxes = Array.from(game.getGrid().getBoxPoints()).sort((a, b) => a - b).join(",");
    const ok = game.move(moveType);
    if (!ok) {
      blockedMoves++;
    } else {
      const nextBoxes = Array.from(game.getGrid().getBoxPoints()).sort((a, b) => a - b).join(",");
      if (nextBoxes !== prevBoxes) pushes++;
    }
    trace.push(canonicalSerialize(game.getGrid().getBoxPoints(), game.getGrid().getPlayerPoint()));
  }

  const solved = game.getStatus() === GameStatusConstant.WIN;
  const boxesOnGoal = game.countBoxesOnGoal();
  const totalMoves = actions.length;
  const effectiveMoves = game.getMoveNum();
  const finalScore = solved ? 10000 - totalMoves : boxesOnGoal * 100 - totalMoves;

  const actionsSha256 = sha256Hex(actions.join(","));
  const stateSha256 = sha256Hex(trace.join("\n"));
  const determinismHash = sha256Hex(
    `${level.id}|${actionsSha256}|${stateSha256}|${finalScore}|${totalMoves}|${solved}`,
  );

  return {
    solved,
    totalMoves,
    effectiveMoves,
    pushes,
    blockedMoves,
    boxesOnGoal,
    finalScore,
    actionsSha256,
    stateSha256,
    determinismHash,
    finalState: trace[trace.length - 1],
  };
}

export function doubleRunVerify(level, actions) {
  const run1 = runActions(level, actions);
  const run2 = runActions(level, actions);
  const match =
    run1.determinismHash === run2.determinismHash &&
    run1.actionsSha256 === run2.actionsSha256 &&
    run1.stateSha256 === run2.stateSha256 &&
    run1.finalScore === run2.finalScore &&
    run1.totalMoves === run2.totalMoves &&
    run1.solved === run2.solved;
  return { match, run1, run2 };
}
