import crypto from "node:crypto";
import { UPSTREAM_META } from "./levels.mjs";

// Exact bitmasks from upstream alexander-fenster/soksol soksol.c:
export const NMAX = 16;
export const MAXBOX = 16;
export const WALL = 1;
export const BOX = 2;
export const DEST = 4;
export const CURR = 8;

export const ACTIONS = ["U", "D", "L", "R"];
export const DIR_DELTAS = {
  U: { dx: 0, dy: -1, upstream: "up" },
  D: { dx: 0, dy: 1, upstream: "down" },
  L: { dx: -1, dy: 0, upstream: "left" },
  R: { dx: 1, dy: 0, upstream: "right" },
};

export function sha256Hex(str) {
  return crypto.createHash("sha256").update(str).digest("hex");
}

export function sha256Prefixed(str) {
  return `sha256:${sha256Hex(str)}`;
}

export function parseLevel(level) {
  const M = level.rows;
  const N = level.cols;
  if (M < 1 || N < 1 || M > NMAX - 2 || N > NMAX - 2) {
    throw new Error(`Level ${level.id} dimensions ${M}x${N} exceed safe NMAX=${NMAX} bounds`);
  }
  if (!Array.isArray(level.grid) || level.grid.length !== M) {
    throw new Error(`Level ${level.id} grid row count mismatch`);
  }

  // 1-indexed padded field matching soksol.c field[NMAX][NMAX] with WALL border
  const field = new Uint8Array(NMAX * NMAX);
  field.fill(WALL);

  let boxCount = 0;
  let destCount = 0;
  let px = -1;
  let py = -1;
  const goals = [];

  for (let i = 1; i <= M; i++) {
    const row = level.grid[i - 1];
    if (row.length !== N) {
      throw new Error(`Level ${level.id} row ${i} length ${row.length} != ${N}`);
    }
    for (let j = 1; j <= N; j++) {
      const c = row[j - 1];
      let val = 0;
      if (c === "x") {
        val = BOX;
        boxCount++;
      } else if (c === "X") {
        val = BOX | DEST;
        boxCount++;
        destCount++;
        goals.push([j, i]);
      } else if (c === "s") {
        if (px !== -1) throw new Error(`Multiple start points in ${level.id}`);
        px = j;
        py = i;
        val = CURR;
      } else if (c === "S") {
        if (px !== -1) throw new Error(`Multiple start points in ${level.id}`);
        px = j;
        py = i;
        val = CURR | DEST;
        destCount++;
        goals.push([j, i]);
      } else if (c === "o") {
        val = DEST;
        destCount++;
        goals.push([j, i]);
      } else if (c === "#") {
        val = WALL;
      } else if (c === ".") {
        val = 0;
      } else {
        throw new Error(`Unknown character '${c}' in ${level.id}`);
      }
      field[i * NMAX + j] = val;
    }
  }

  if (boxCount !== destCount) {
    throw new Error(`Level ${level.id}: boxCount (${boxCount}) != destCount (${destCount})`);
  }
  if (boxCount > MAXBOX) {
    throw new Error(`Level ${level.id}: boxCount (${boxCount}) > MAXBOX (${MAXBOX})`);
  }
  if (px === -1) {
    throw new Error(`Level ${level.id}: start point not defined`);
  }

  return { id: level.id, name: level.name, M, N, field, px, py, boxCount, goals };
}

export function isEmptyCell(val) {
  return (val & (WALL | BOX)) === 0;
}

export function countBoxesOnGoal(state) {
  let count = 0;
  for (let i = 1; i <= state.M; i++) {
    for (let j = 1; j <= state.N; j++) {
      const v = state.field[i * NMAX + j];
      if ((v & DEST) && (v & BOX)) count++;
    }
  }
  return count;
}

// Reproduces the upstream soksol.c:345 field[j][i] swap for diagnostic comparison only.
export function countBoxesOnGoalUpstreamBug(state) {
  let count = 0;
  for (let i = 1; i <= state.M; i++) {
    for (let j = 1; j <= state.N; j++) {
      const v = state.field[j * NMAX + i];
      if ((v & DEST) && (v & BOX)) count++;
    }
  }
  return count;
}

// Exact 4-bit nibble packing from upstream encode_position()
export function encodePosition(state) {
  const total = state.M * state.N;
  const codeLen = Math.ceil(total / 2);
  const buf = new Uint8Array(codeLen);
  let idx = 0;
  let half = 0;
  let val = 0;
  for (let i = 1; i <= state.M; i++) {
    for (let j = 1; j <= state.N; j++) {
      const cell = state.field[i * NMAX + j] & 0x0f;
      if (half === 0) {
        val = cell;
        half = 1;
      } else {
        buf[idx++] = val | (cell << 4);
        half = 0;
        val = 0;
      }
    }
  }
  if (half === 1) buf[idx++] = val;
  return buf;
}

export function serializeState(state) {
  const lines = [];
  for (let i = 1; i <= state.M; i++) {
    let row = "";
    for (let j = 1; j <= state.N; j++) {
      const v = state.field[i * NMAX + j];
      if (v & WALL) row += "#";
      else if ((v & BOX) && (v & DEST)) row += "X";
      else if (v & BOX) row += "x";
      else if ((v & CURR) && (v & DEST)) row += "S";
      else if (v & CURR) row += "s";
      else if (v & DEST) row += "o";
      else row += ".";
    }
    lines.push(row);
  }
  return `${state.M}x${state.N}@(${state.px},${state.py})\n${lines.join("\n")}`;
}

export function step(state, action) {
  const d = DIR_DELTAS[action];
  if (!d) throw new Error(`Invalid action: ${action}`);
  const x = state.px;
  const y = state.py;
  const nx = x + d.dx;
  const ny = y + d.dy;
  const currIdx = y * NMAX + x;
  const nextIdx = ny * NMAX + nx;
  const nextVal = state.field[nextIdx];

  if (isEmptyCell(nextVal)) {
    state.field[currIdx] &= ~CURR;
    state.field[nextIdx] |= CURR;
    state.px = nx;
    state.py = ny;
    return { moved: true, pushed: false, blocked: false };
  }
  if (nextVal & BOX) {
    const bx = nx + d.dx;
    const by = ny + d.dy;
    const beyondIdx = by * NMAX + bx;
    if (isEmptyCell(state.field[beyondIdx])) {
      state.field[currIdx] &= ~CURR;
      state.field[nextIdx] |= CURR;
      state.field[nextIdx] &= ~BOX;
      state.field[beyondIdx] |= BOX;
      state.px = nx;
      state.py = ny;
      return { moved: true, pushed: true, blocked: false };
    }
  }
  return { moved: false, pushed: false, blocked: true };
}

export function replayActions(level, actions) {
  const state = parseLevel(level);
  let pushes = 0;
  let effectiveMoves = 0;
  let blockedMoves = 0;

  for (const a of actions) {
    const res = step(state, a);
    if (res.moved) effectiveMoves++;
    if (res.pushed) pushes++;
    if (res.blocked) blockedMoves++;
  }

  const boxesOnGoal = countBoxesOnGoal(state);
  const solved = boxesOnGoal === state.boxCount;
  const totalMoves = actions.length;
  const finalScore = solved ? 10000 - totalMoves : boxesOnGoal * 100 - totalMoves;

  const stateText = serializeState(state);
  const stateSha256 = sha256Prefixed(stateText);
  const actionsSha256 = sha256Prefixed(JSON.stringify(actions));
  const determinismHash = sha256Prefixed(
    JSON.stringify({
      game_id: "ext_js_soksol",
      commit_sha: UPSTREAM_META.commitShort,
      level_id: level.id,
      rng_seed: 0,
      actions,
      final_score: finalScore,
      frames_or_moves: totalMoves,
      solved,
      pushes,
      blocked_moves: blockedMoves,
      boxes_on_goal: boxesOnGoal,
      state_sha256: stateSha256,
    })
  );

  return {
    solved,
    totalMoves,
    effectiveMoves,
    pushes,
    blockedMoves,
    boxesOnGoal,
    finalScore,
    stateSha256,
    actionsSha256,
    determinismHash,
    finalStateText: stateText,
  };
}

export function doubleRunVerify(level, actions) {
  const r1 = replayActions(level, actions);
  const r2 = replayActions(level, actions);
  const match =
    r1.determinismHash === r2.determinismHash &&
    r1.actionsSha256 === r2.actionsSha256 &&
    r1.stateSha256 === r2.stateSha256 &&
    r1.finalScore === r2.finalScore &&
    r1.totalMoves === r2.totalMoves &&
    r1.solved === r2.solved;
  return { match, run1: r1, run2: r2 };
}
