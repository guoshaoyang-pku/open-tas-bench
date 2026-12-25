// Headless deterministic Node.js adapter for yahiaetman/sokosolve (Sokoban only).
// Upstream: https://github.com/yahiaetman/sokosolve
// License: MIT License, Copyright (c) 2021 Yahia Zakaria
// Commit: b931d58eb8ad7579dd370831912f87afa28424f7

import crypto from "node:crypto";

export const GAME_ID = "ext_js_sokosolve";
export const UPSTREAM_REPO = "yahiaetman/sokosolve";
export const UPSTREAM_COMMIT_FULL = "b931d58eb8ad7579dd370831912f87afa28424f7";
export const UPSTREAM_COMMIT_SHORT = "b931d58e";
export const UPSTREAM_LICENSE = "MIT";

export const CANONICAL_ACTIONS = ["U", "D", "L", "R"];
const DELTAS = {
  U: [0, -1],
  D: [0, 1],
  L: [-1, 0],
  R: [1, 0],
};

// Curated verbatim upstream puzzles from yahiaetman/sokosolve test_cases/*.txt and example.py.
// Tile alphabet matches solver.h:
//   '.' empty, 'W'/'w' wall, 'A'/'a' player, '1' crate, '0' goal, '+' player on goal, 'g' crate on goal.
export const CURATED_LEVELS = [
  {
    level_id: "tests_4x4_04",
    source_file: "test_cases/tests_4x4.txt",
    name: "tests_4x4 #4",
    width: 4,
    height: 4,
    upstream_expected_moves: 12,
    rows: [
      "..0.",
      "..+.",
      ".11.",
      "....",
    ],
  },
  {
    level_id: "tests_4x4_05",
    source_file: "test_cases/tests_4x4.txt",
    name: "tests_4x4 #5",
    width: 4,
    height: 4,
    upstream_expected_moves: 2,
    rows: [
      ".Wg.",
      "gW..",
      ".WWW",
      "A.10",
    ],
  },
  {
    level_id: "tests_rect_02",
    source_file: "test_cases/tests_rect.txt",
    name: "tests_rect #2",
    width: 4,
    height: 3,
    upstream_expected_moves: 4,
    rows: [
      "..A.",
      ".11.",
      ".00.",
    ],
  },
  {
    level_id: "tests_rect_03",
    source_file: "test_cases/tests_rect.txt",
    name: "tests_rect #3",
    width: 3,
    height: 4,
    upstream_expected_moves: 9,
    rows: [
      "...",
      ".1+",
      "01.",
      "www",
    ],
  },
  {
    level_id: "example_7x7",
    source_file: "example.py",
    name: "example.py 7x7",
    width: 7,
    height: 7,
    upstream_expected_moves: null,
    rows: [
      "...0...",
      ".......",
      ".W.1W.A",
      ".W.1..W",
      "...10..",
      ".......",
      "..010..",
    ],
  },
  {
    level_id: "tests_7x7_02",
    source_file: "test_cases/tests_7x7.txt",
    name: "tests_7x7 #2",
    width: 7,
    height: 7,
    upstream_expected_moves: 15,
    rows: [
      ".00000.",
      ".11111.",
      ".......",
      "A..gg..",
      "...gW..",
      ".......",
      ".......",
    ],
  },
  {
    level_id: "tests_7x7_04",
    source_file: "test_cases/tests_7x7.txt",
    name: "tests_7x7 #4",
    width: 7,
    height: 7,
    upstream_expected_moves: 54,
    rows: [
      "0......",
      "..0...0",
      "..1.W.1",
      "....W0.",
      "..11WWW",
      "A...1.W",
      "......0",
    ],
  },
  {
    level_id: "tests_rect_01",
    source_file: "test_cases/tests_rect.txt",
    name: "tests_rect #1",
    width: 11,
    height: 6,
    upstream_expected_moves: 59,
    rows: [
      ".w.wwwgw.ww",
      ".www.wgww.w",
      "...10ggw..w",
      "w.0000g0w..",
      "w.1111g1.w.",
      "w.....0..1A",
    ],
  },
];

export function getLevel(levelId) {
  const lvl = CURATED_LEVELS.find((l) => l.level_id === levelId);
  if (!lvl) {
    throw new Error(`Unknown level_id: ${levelId}`);
  }
  return lvl;
}

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

// Parse level using the exact outer-wall padding rule from solver.h parse_problem():
// a WxH level becomes (W+2)x(H+2) with walls along the entire outer border.
export function parseState(level) {
  const innerW = level.width;
  const innerH = level.height;
  const W = innerW + 2;
  const H = innerH + 2;
  const walls = new Uint8Array(W * H);
  const goals = new Uint8Array(W * H);
  const crates = new Uint8Array(W * H);
  let player = -1;
  let numCrates = 0;
  let numGoals = 0;

  for (let x = 0; x < W; x++) {
    walls[x] = 1;
    walls[(H - 1) * W + x] = 1;
  }
  for (let y = 0; y < H; y++) {
    walls[y * W] = 1;
    walls[y * W + (W - 1)] = 1;
  }

  for (let r = 0; r < innerH; r++) {
    const row = level.rows[r];
    if (row.length !== innerW) {
      throw new Error(`Level ${level.level_id} row ${r} length ${row.length} != ${innerW}`);
    }
    for (let c = 0; c < innerW; c++) {
      const ch = row[c];
      const idx = (r + 1) * W + (c + 1);
      if (ch === "W" || ch === "w") {
        walls[idx] = 1;
      } else if (ch === "A" || ch === "a") {
        player = idx;
      } else if (ch === "1") {
        crates[idx] = 1;
        numCrates++;
      } else if (ch === "0") {
        goals[idx] = 1;
        numGoals++;
      } else if (ch === "+") {
        player = idx;
        goals[idx] = 1;
        numGoals++;
      } else if (ch === "g") {
        crates[idx] = 1;
        goals[idx] = 1;
        numCrates++;
        numGoals++;
      } else if (ch === ".") {
        // empty
      } else {
        throw new Error(`Unexpected tile '${ch}' in ${level.level_id} at (${c},${r})`);
      }
    }
  }

  if (player < 0) throw new Error(`No player in ${level.level_id}`);
  if (numCrates !== numGoals) {
    throw new Error(`Crate/goal mismatch in ${level.level_id}: ${numCrates} vs ${numGoals}`);
  }

  return {
    W,
    H,
    innerW,
    innerH,
    walls,
    goals,
    crates,
    player,
    numCrates,
    moves: 0,
    effectiveMoves: 0,
    pushes: 0,
    blockedMoves: 0,
  };
}

export function boxesOnGoal(state) {
  let count = 0;
  for (let i = 0; i < state.crates.length; i++) {
    if (state.crates[i] && state.goals[i]) count++;
  }
  return count;
}

export function isSolved(state) {
  return boxesOnGoal(state) === state.numCrates;
}

export function step(state, action) {
  const dir = action.toUpperCase();
  const delta = DELTAS[dir];
  if (!delta) {
    throw new Error(`Invalid action: ${action}`);
  }
  const [dx, dy] = delta;
  const px = state.player % state.W;
  const py = Math.floor(state.player / state.W);
  const nx = px + dx;
  const ny = py + dy;
  const nIdx = ny * state.W + nx;
  state.moves++;

  if (state.walls[nIdx]) {
    state.blockedMoves++;
    return { moved: false, pushed: false };
  }
  if (state.crates[nIdx]) {
    const bx = nx + dx;
    const by = ny + dy;
    const bIdx = by * state.W + bx;
    if (state.walls[bIdx] || state.crates[bIdx]) {
      state.blockedMoves++;
      return { moved: false, pushed: false };
    }
    state.crates[nIdx] = 0;
    state.crates[bIdx] = 1;
    state.player = nIdx;
    state.effectiveMoves++;
    state.pushes++;
    return { moved: true, pushed: true };
  }
  state.player = nIdx;
  state.effectiveMoves++;
  return { moved: true, pushed: false };
}

export function formatBoard(state) {
  const lines = [];
  for (let y = 0; y < state.H; y++) {
    let line = "";
    for (let x = 0; x < state.W; x++) {
      const idx = y * state.W + x;
      const isWall = state.walls[idx] === 1;
      const isGoal = state.goals[idx] === 1;
      const isCrate = state.crates[idx] === 1;
      const isPlayer = state.player === idx;
      if (isWall) line += "W";
      else if (isPlayer && isGoal) line += "+";
      else if (isPlayer) line += "A";
      else if (isCrate && isGoal) line += "g";
      else if (isCrate) line += "1";
      else if (isGoal) line += "0";
      else line += ".";
    }
    lines.push(line);
  }
  return lines.join("\n");
}

export function computeScore(solved, totalMoves, onGoalCount) {
  return solved ? 10000 - totalMoves : onGoalCount * 100 - totalMoves;
}

export function replayActions(level, actions) {
  const state = parseState(level);
  const canon = actions.map((a) => String(a).toUpperCase());
  for (const a of canon) {
    step(state, a);
  }
  const onGoal = boxesOnGoal(state);
  const solved = onGoal === state.numCrates;
  const board = formatBoard(state);
  const actionsSha256 = sha256Hex(JSON.stringify(canon));
  const statePayload = JSON.stringify({
    level_id: level.level_id,
    board,
    solved,
    moves: state.moves,
    effective_moves: state.effectiveMoves,
    pushes: state.pushes,
    blocked_moves: state.blockedMoves,
    boxes_on_goal: onGoal,
  });
  const stateSha256 = sha256Hex(statePayload);
  const finalScore = computeScore(solved, state.moves, onGoal);
  const determinismHash = sha256Hex(
    JSON.stringify({
      game_id: GAME_ID,
      commit_sha: UPSTREAM_COMMIT_SHORT,
      level_id: level.level_id,
      rng_seed: 0,
      actions_sha256: actionsSha256,
      state_sha256: stateSha256,
      final_score: finalScore,
    })
  );
  return {
    actions: canon,
    solved,
    boxes_on_goal: onGoal,
    num_boxes: state.numCrates,
    total_moves: state.moves,
    effective_moves: state.effectiveMoves,
    pushes: state.pushes,
    blocked_moves: state.blockedMoves,
    final_score: finalScore,
    board,
    actions_sha256: actionsSha256,
    state_sha256: stateSha256,
    determinism_hash: determinismHash,
  };
}

export function doubleRunVerify(level, actions) {
  const r1 = replayActions(level, actions);
  const r2 = replayActions(level, actions);
  const match =
    r1.actions_sha256 === r2.actions_sha256 &&
    r1.state_sha256 === r2.state_sha256 &&
    r1.determinism_hash === r2.determinism_hash &&
    r1.solved === r2.solved &&
    r1.final_score === r2.final_score;
  return { match, result: r1 };
}
