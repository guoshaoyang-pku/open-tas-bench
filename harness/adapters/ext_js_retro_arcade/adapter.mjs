#!/usr/bin/env node
/**
 * Deterministic open-tas-bench adapter & CLI harness for Minjia-Hu/retro-arcade
 * Commit: 48894f3846a0627e501eb9c7e7488094170d728a (MIT)
 * Covered games: breakout, tetris, flappy (Snake strictly EXCLUDED).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as B from "./logic/breakout/logic.js";
import * as T from "./logic/tetris/logic.js";
import * as F from "./logic/flappy/logic.js";

export const GAME_ID = "ext_js_retro_arcade";
export const COMMIT_SHA = "48894f3846a0627e501eb9c7e7488094170d728a";
export const SHORT_SHA = "48894f3846a0";
export const TICK_RATE_HZ = 60;
export const DT = 1 / TICK_RATE_HZ;
export const KEY_PADDLE_SPEED = 300; // from src/games/breakout/index.ts

export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function round4(x) {
  return Math.round(x * 10000) / 10000;
}

function cloneBreakout(s) {
  return {
    paddleX: s.paddleX,
    ballX: s.ballX,
    ballY: s.ballY,
    vx: s.vx,
    vy: s.vy,
    bricks: s.bricks.map((b) => ({ ...b })),
    level: s.level,
    lives: s.lives,
    score: s.score,
    status: s.status,
  };
}

function makeBreakoutAtLevel(level) {
  const s = B.createState();
  s.level = level;
  s.bricks = B.makeBricks(level);
  return s;
}

function breakoutStep(s, cmd) {
  if (cmd === "S") {
    B.launch(s);
  } else if (cmd === "L") {
    B.movePaddle(s, s.paddleX - KEY_PADDLE_SPEED * DT);
  } else if (cmd === "R") {
    B.movePaddle(s, s.paddleX + KEY_PADDLE_SPEED * DT);
  }
  const steps = Math.max(1, Math.ceil((B.speedFor(s.level) * DT) / 12));
  const subDt = DT / steps;
  let cleared = false;
  let lost = false;
  let over = false;
  let broke = 0;
  let paddleHit = false;
  for (let i = 0; i < steps; i++) {
    const ev = B.tick(s, subDt);
    if (ev.broke) broke++;
    if (ev.paddleHit) paddleHit = true;
    if (ev.lost) lost = true;
    if (ev.cleared) {
      cleared = true;
      break;
    }
    if (ev.over) {
      over = true;
      break;
    }
  }
  return { cleared, lost, over, broke, paddleHit };
}

function breakoutStateDigest(s) {
  return sha256(
    JSON.stringify({
      paddleX: round4(s.paddleX),
      ballX: round4(s.ballX),
      ballY: round4(s.ballY),
      vx: round4(s.vx),
      vy: round4(s.vy),
      level: s.level,
      lives: s.lives,
      score: s.score,
      status: s.status,
      alive: s.bricks.map((b) => (b.alive ? 1 : 0)).join(""),
    })
  );
}

/**
 * Simulate Breakout forward to see where the ball lands (next paddle crossing or clear/loss)
 */
function breakoutFindTargetX(s, mode, preferredOffset) {
  const sim = cloneBreakout(s);
  let targetX = sim.ballX;
  for (let k = 0; k < 240; k++) {
    if (sim.status !== "playing") break;
    // Predict where ball center crosses PADDLE_Y - BALL_R while falling
    const prevY = sim.ballY;
    const ev = B.tick(sim, DT);
    if (ev.cleared) break;
    if (sim.vy > 0 && sim.ballY + B.BALL_R >= B.PADDLE_Y - 1 && prevY < sim.ballY) {
      targetX = sim.ballX;
      break;
    }
    if (sim.ballY - B.BALL_R > B.H) {
      targetX = sim.ballX;
      break;
    }
  }
  if (mode === "tas") {
    targetX -= preferredOffset * (B.PADDLE_W / 2);
  }
  return Math.max(B.PADDLE_W / 2, Math.min(B.W - B.PADDLE_W / 2, targetX));
}

function chooseBestBreakoutOffset(s, maxTicksLeft, recentKeys) {
  const offsets = [-0.95, -0.82, -0.68, -0.54, -0.4, -0.26, -0.13, 0, 0.13, 0.26, 0.4, 0.54, 0.68, 0.82, 0.95];
  const simBall = cloneBreakout(s);
  let landX = simBall.ballX;
  let landTicks = 0;
  for (let k = 1; k <= 300; k++) {
    const ev = B.tick(simBall, DT);
    if (ev.cleared) return { offset: 0 };
    if (simBall.vy > 0 && simBall.ballY + B.BALL_R >= B.PADDLE_Y) {
      landX = simBall.ballX;
      landTicks = k;
      break;
    }
    if (simBall.ballY - B.BALL_R > B.H) {
      landX = simBall.ballX;
      landTicks = k;
      break;
    }
  }
  if (landTicks === 0) return { offset: 0 };

  const aliveBricks = s.bricks.filter((b) => b.alive);
  const maxMove = landTicks * KEY_PADDLE_SPEED * DT;
  let bestScore = -Infinity;
  let bestOffset = 0;

  for (const off of offsets) {
    const desiredPaddleX = Math.max(
      B.PADDLE_W / 2,
      Math.min(B.W - B.PADDLE_W / 2, landX - off * (B.PADDLE_W / 2))
    );
    if (Math.abs(desiredPaddleX - s.paddleX) > maxMove + 2) continue;

    // Simulate the hit and up to 480 ticks ahead (multiple bricks / fast clear!)
    const test = cloneBreakout(s);
    let ok = true;
    let broke = 0;
    let firstBreakTick = 480;
    let cleared = false;
    let hitDone = false;
    let ticksUsed = 0;
    let minBrickDist = 9999;

    for (let k = 0; k < Math.min(480, maxTicksLeft); k++) {
      ticksUsed = k + 1;
      let cmd = "0";
      if (!hitDone) {
        const dx = desiredPaddleX - test.paddleX;
        if (Math.abs(dx) > 2.5) cmd = dx > 0 ? "R" : "L";
      } else {
        const dxb = test.ballX - test.paddleX;
        if (Math.abs(dxb) > 2.5) cmd = dxb > 0 ? "R" : "L";
      }
      const ev = breakoutStep(test, cmd);
      if (ev.broke) {
        broke += ev.broke;
        if (firstBreakTick === 480) firstBreakTick = ticksUsed;
      }
      if (ev.paddleHit) hitDone = true;
      if (ev.cleared) {
        cleared = true;
        break;
      }
      if (ev.lost || ev.over) {
        ok = false;
        break;
      }
      if (hitDone && test.vy < 0 && test.ballY < 200) {
        for (const b of test.bricks) {
          if (!b.alive) continue;
          const d = Math.hypot(test.ballX - (b.x + b.w / 2), test.ballY - (b.y + b.h / 2));
          if (d < minBrickDist) minBrickDist = d;
        }
      }
    }

    if (!ok) continue;
    const key = `${Math.round(landX / 12)}:${off}:${aliveBricks.length}`;
    const repeatPenalty = recentKeys && recentKeys.has(key) ? -800 : 0;
    const score =
      (cleared ? 500000 - ticksUsed * 100 : 0) +
      broke * 400 +
      (broke > 0 ? (480 - firstBreakTick) * 1.5 : -minBrickDist * 2.0) +
      Math.abs(off) * 35 +
      repeatPenalty;

    if (score > bestScore) {
      bestScore = score;
      bestOffset = off;
    }
  }
  if (recentKeys) {
    recentKeys.add(`${Math.round(landX / 12)}:${bestOffset}:${aliveBricks.length}`);
    if (recentKeys.size > 40) recentKeys.clear();
  }
  return { offset: bestOffset };
}

export function runBreakout({ mode = "tas", level = 1, maxTicks = 12000, launchX = null, seed = 42 } = {}) {
  const s = makeBreakoutAtLevel(level);
  const startBricks = s.bricks.length;
  const actions = [];
  let ticks = 0;
  let cleared = false;
  let livesLost = 0;
  let over = false;
  let chosenOffset = 0;
  let lastNeedPick = true;
  let paddleHits = 0;
  const recentKeys = new Set();

  // Determine launch position
  let desiredLaunchX = B.W / 2;
  if (mode === "tas") {
    if (launchX !== null) {
      desiredLaunchX = launchX;
    } else {
      // Quick search over launch positions reachable in <= 25 ticks
      let bestScore = -Infinity;
      for (const lx of [120, 140, 155, 160, 165, 180, 200]) {
        const sim = makeBreakoutAtLevel(level);
        const moveTicks = Math.ceil(Math.abs(lx - sim.paddleX) / (KEY_PADDLE_SPEED * DT));
        for (let i = 0; i < moveTicks; i++) {
          B.movePaddle(sim, sim.paddleX + Math.sign(lx - sim.paddleX) * KEY_PADDLE_SPEED * DT);
        }
        B.launch(sim);
        let broke = 0;
        let dead = false;
        let clr = false;
        let clrTick = 0;
        for (let k = 0; k < 240; k++) {
          const dx = sim.ballX - sim.paddleX;
          const ev = breakoutStep(sim, Math.abs(dx) > 2.5 ? (dx > 0 ? "R" : "L") : "0");
          broke += ev.broke;
          if (ev.cleared) { clr = true; clrTick = k; break; }
          if (ev.lost) { dead = true; break; }
        }
        const sc = (clr ? 10000 - clrTick : 0) + (dead ? -1000 : 0) + broke * 40 - moveTicks * 0.5;
        if (sc > bestScore) { bestScore = sc; desiredLaunchX = lx; }
      }
    }
  }

  for (let t = 0; t < maxTicks; t++) {
    let cmd = "0";
    if (s.status === "ready") {
      const dx = desiredLaunchX - s.paddleX;
      if (t === 0 && mode === "baseline") {
        cmd = "S";
      } else if (Math.abs(dx) > 2.6) {
        cmd = dx > 0 ? "R" : "L";
      } else {
        cmd = "S";
        lastNeedPick = true;
      }
    } else if (s.status === "playing") {
      if (mode === "baseline") {
        // Simple naive tracker: only chase ball when falling or close
        const dx = s.ballX - s.paddleX;
        if (Math.abs(dx) > 6) cmd = dx > 0 ? "R" : "L";
      } else {
        if (s.vy > 0 && lastNeedPick && s.ballY > 120) {
          const picked = chooseBestBreakoutOffset(s, maxTicks - t, recentKeys);
          chosenOffset = picked.offset;
          lastNeedPick = false;
        }
        const targetX = breakoutFindTargetX(s, "tas", chosenOffset);
        const dx = targetX - s.paddleX;
        if (Math.abs(dx) > 2.5) cmd = dx > 0 ? "R" : "L";
      }
    }

    if (cmd !== "0") actions.push(`${t}:${cmd}`);
    const ev = breakoutStep(s, cmd);
    ticks = t + 1;
    if (ev.paddleHit) {
      paddleHits++;
      lastNeedPick = true;
    }
    if (ev.lost) {
      livesLost++;
      lastNeedPick = true;
    }
    if (ev.cleared) {
      cleared = true;
      break;
    }
    if (ev.over) {
      over = true;
      break;
    }
  }

  const bricksRemaining = cleared ? 0 : s.bricks.filter((b) => b.alive).length;
  const stateDigest = breakoutStateDigest(s);
  const actionsSha = sha256(JSON.stringify(actions));
  const payload = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: SHORT_SHA,
    level_id: `breakout_l${level}`,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: s.score,
    frames_or_moves: ticks,
    metric_label: "score",
    higher_is_better: true,
    agent_id: mode === "tas" ? "retro_arcade_breakout_tas_v1" : "retro_arcade_breakout_baseline_v1",
    verified_at: new Date().toISOString(),
    verified_double_run: false,
    extra: {
      subgame: "breakout",
      level,
      cleared,
      game_over: over,
      lives_remaining: s.lives,
      lives_lost: livesLost,
      ticks,
      bricks_total: startBricks,
      bricks_broken: startBricks - bricksRemaining,
      bricks_remaining: bricksRemaining,
      paddle_hits: paddleHits,
      actions_count: actions.length,
      actions_sha256: actionsSha,
      state_digest: stateDigest,
    },
  };
  payload.determinism_hash = sha256(
    JSON.stringify({
      game_id: payload.game_id,
      commit_sha: payload.commit_sha,
      level_id: payload.level_id,
      rng_seed: payload.rng_seed,
      tick_rate_hz: payload.tick_rate_hz,
      final_score: payload.final_score,
      frames_or_moves: payload.frames_or_moves,
      actions_sha256: actionsSha,
      state_digest: stateDigest,
    })
  );
  return payload;
}

export function replayBreakout(replay) {
  const level = replay.extra.level;
  const s = makeBreakoutAtLevel(level);
  const actionMap = new Map();
  for (const a of replay.actions) {
    const [tStr, cmd] = a.split(":");
    actionMap.set(Number(tStr), cmd);
  }
  let cleared = false;
  let livesLost = 0;
  let over = false;
  for (let t = 0; t < replay.frames_or_moves; t++) {
    const cmd = actionMap.get(t) || "0";
    const ev = breakoutStep(s, cmd);
    if (ev.lost) livesLost++;
    if (ev.cleared) { cleared = true; break; }
    if (ev.over) { over = true; break; }
  }
  const stateDigest = breakoutStateDigest(s);
  const actionsSha = sha256(JSON.stringify(replay.actions));
  const detHash = sha256(
    JSON.stringify({
      game_id: replay.game_id,
      commit_sha: replay.commit_sha,
      level_id: replay.level_id,
      rng_seed: replay.rng_seed,
      tick_rate_hz: replay.tick_rate_hz,
      final_score: s.score,
      frames_or_moves: replay.frames_or_moves,
      actions_sha256: actionsSha,
      state_digest: stateDigest,
    })
  );
  return {
    final_score: s.score,
    cleared,
    livesLost,
    over,
    actions_sha256: actionsSha,
    state_digest: stateDigest,
    determinism_hash: detHash,
  };
}

// ======================= TETRIS =======================

function evaluateBoard(board, linesCleared, landingHeight, erodedCells, mode) {
  const heights = new Array(T.COLS).fill(0);
  let holes = 0;
  let buriedCells = 0;
  for (let x = 0; x < T.COLS; x++) {
    let seen = false;
    let colAbove = 0;
    for (let y = 0; y < T.ROWS; y++) {
      const v = board[y * T.COLS + x];
      if (v !== 0) {
        if (!seen) {
          heights[x] = T.ROWS - y;
          seen = true;
        }
        colAbove++;
      } else if (seen) {
        holes++;
        buriedCells += colAbove;
      }
    }
  }
  const aggHeight = heights.reduce((a, b) => a + b, 0);
  let bumpiness = 0;
  for (let x = 0; x < T.COLS - 1; x++) {
    bumpiness += Math.abs(heights[x] - heights[x + 1]);
  }
  if (mode === "baseline") {
    return linesCleared * 1.5 - aggHeight * 0.55 - holes * 1.2 - bumpiness * 0.2;
  }

  // Row & column transitions (Dellacherie)
  let rowTrans = 0;
  for (let y = 0; y < T.ROWS; y++) {
    let prev = 1;
    for (let x = 0; x < T.COLS; x++) {
      const cur = board[y * T.COLS + x] !== 0 ? 1 : 0;
      if (cur !== prev) rowTrans++;
      prev = cur;
    }
    if (prev === 0) rowTrans++;
  }
  let colTrans = 0;
  for (let x = 0; x < T.COLS; x++) {
    let prev = 1;
    for (let y = 0; y < T.ROWS; y++) {
      const cur = board[y * T.COLS + x] !== 0 ? 1 : 0;
      if (cur !== prev) colTrans++;
      prev = cur;
    }
    if (prev === 0) colTrans++;
  }
  // Well sums
  let wells = 0;
  for (let x = 0; x < T.COLS; x++) {
    const leftH = x === 0 ? T.ROWS : heights[x - 1];
    const rightH = x === T.COLS - 1 ? T.ROWS : heights[x + 1];
    const minSide = Math.min(leftH, rightH);
    if (minSide > heights[x]) {
      const d = minSide - heights[x];
      wells += (d * (d + 1)) / 2;
    }
  }

  const maxHeight = Math.max(...heights);
  // Compute single clean right-column well when safe (maxHeight <= 13)
  let nonRightWells = 0;
  for (let x = 0; x < T.COLS - 1; x++) {
    const leftH = x === 0 ? T.ROWS : heights[x - 1];
    const rightH = heights[x + 1];
    const minSide = Math.min(leftH, rightH);
    if (minSide > heights[x]) {
      const d = minSide - heights[x];
      nonRightWells += (d * (d + 1)) / 2;
    }
  }
  const rightDepth = heights[T.COLS - 2] - heights[T.COLS - 1];
  const tetrisWellBonus = maxHeight <= 13 && rightDepth > 0 ? Math.min(rightDepth, 4) * 1.4 : -Math.max(0, rightDepth) * 0.6;
  const lineBonus =
    maxHeight <= 13
      ? [0, -0.4, 1.2, 5.5, 28.0][linesCleared] || 0
      : [0, 1.8, 5.0, 10.0, 28.0][linesCleared] || 0;

  return (
    lineBonus * 2.5 +
    erodedCells * 0.35 +
    tetrisWellBonus -
    landingHeight * 0.35 -
    rowTrans * 0.45 -
    colTrans * 0.65 -
    holes * 4.5 -
    buriedCells * 0.18 -
    nonRightWells * 0.85 -
    aggHeight * 0.06 -
    bumpiness * 0.22 -
    Math.max(0, maxHeight - 13) * 1.8
  );
}

function simulateDrop(board, type, rot, x) {
  const active = { type, rot, x, y: 0 };
  if (T.collides(board, active)) return null;
  let y = 0;
  while (!T.collides(board, { type, rot, x, y: y + 1 })) y++;
  const nb = board.slice();
  const cells = T.rotatedCells(type, rot);
  let minY = T.ROWS;
  let maxY = -1;
  for (const [cx, cy] of cells) {
    const by = y + cy;
    const bx = x + cx;
    if (by < 0) return null;
    nb[by * T.COLS + bx] = type + 1;
    if (by < minY) minY = by;
    if (by > maxY) maxY = by;
  }
  const fullRows = [];
  const kept = [];
  for (let ry = 0; ry < T.ROWS; ry++) {
    const row = nb.slice(ry * T.COLS, (ry + 1) * T.COLS);
    if (row.every((v) => v !== 0)) {
      fullRows.push(ry);
    } else {
      kept.push(row);
    }
  }
  const cleared = fullRows.length;
  let erodedCells = 0;
  if (cleared > 0) {
    let pieceInCleared = 0;
    for (const [, cy] of cells) {
      if (fullRows.includes(y + cy)) pieceInCleared++;
    }
    erodedCells = cleared * pieceInCleared;
  }
  while (kept.length < T.ROWS) kept.unshift(new Array(T.COLS).fill(0));
  const landingHeight = T.ROWS - (minY + maxY) / 2;
  return { board: kept.flat(), cleared, landingHeight, erodedCells };
}

function bestPlacementForType(board, type, nextType, mode) {
  let best = null;
  const maxRot = type === 1 ? 1 : type === 0 || type === 3 || type === 4 ? 2 : 4;
  for (let rot = 0; rot < maxRot; rot++) {
    const cells = T.rotatedCells(type, rot);
    const minCx = Math.min(...cells.map((c) => c[0]));
    const maxCx = Math.max(...cells.map((c) => c[0]));
    for (let x = -minCx; x <= T.COLS - 1 - maxCx; x++) {
      const res = simulateDrop(board, type, rot, x);
      if (!res) continue;
      let val = evaluateBoard(res.board, res.cleared, res.landingHeight, res.erodedCells, mode);
      if (mode === "tas" && nextType !== null) {
        // 2-ply lookahead over next piece
        let best2 = -Infinity;
        const maxRot2 = nextType === 1 ? 1 : nextType === 0 || nextType === 3 || nextType === 4 ? 2 : 4;
        for (let r2 = 0; r2 < maxRot2; r2++) {
          const c2 = T.rotatedCells(nextType, r2);
          const min2 = Math.min(...c2.map((c) => c[0]));
          const max2 = Math.max(...c2.map((c) => c[0]));
          for (let x2 = -min2; x2 <= T.COLS - 1 - max2; x2++) {
            const res2 = simulateDrop(res.board, nextType, r2, x2);
            if (!res2) continue;
            const v2 = evaluateBoard(res2.board, res2.cleared, res2.landingHeight, res2.erodedCells, "tas");
            if (v2 > best2) best2 = v2;
          }
        }
        val = val * 0.55 + (best2 === -Infinity ? -1000 : best2) * 0.45;
      }
      if (!best || val > best.val) {
        best = { rot, x, val, cleared: res.cleared };
      }
    }
  }
  return best;
}

function chooseTetrisPlan(s, mode) {
  const curType = s.current.type;
  const optCur = bestPlacementForType(s.board, curType, mode === "tas" ? s.next : null, mode);
  let best = optCur ? { useHold: false, ...optCur } : null;

  if (mode === "tas" && !s.holdUsed) {
    const altType = s.hold === null ? s.next : s.hold;
    const altNext = s.hold === null ? (s.bag.length > 0 ? s.bag[0] : null) : s.next;
    const optHold = bestPlacementForType(s.board, altType, altNext, mode);
    if (optHold && (!best || optHold.val > best.val + 0.01)) {
      best = { useHold: true, ...optHold };
    }
  }
  return best;
}

function tetrisStateDigest(s) {
  return sha256(
    JSON.stringify({
      score: s.score,
      lines: s.lines,
      status: s.status,
      board: s.board.join(""),
      cur: s.current,
      next: s.next,
      hold: s.hold,
    })
  );
}

function applyTetrisCmd(s, cmd, rng) {
  if (cmd === "S") T.start(s);
  else if (cmd === "L") T.move(s, -1);
  else if (cmd === "R") T.move(s, 1);
  else if (cmd === "U") T.rotate(s);
  else if (cmd === "C") T.holdPiece(s, rng);
  else if (cmd === "D") T.softDrop(s);
  else if (cmd === "H") return T.hardDrop(s, rng);
  return { locked: false, cleared: 0, over: s.status === "over" };
}

export function runTetris({ mode = "tas", seed = 42, maxTicks = 1500 } = {}) {
  const rng = makeRng(seed);
  const s = T.createState(rng);
  const actions = [];
  let plan = null;
  let piecesLocked = 0;
  let tetrises = 0;
  let triples = 0;
  let doubles = 0;
  let singles = 0;
  let ticks = 0;

  for (let t = 0; t < maxTicks; t++) {
    let cmd = null;
    if (s.status === "ready") {
      cmd = "S";
    } else if (s.status === "playing") {
      if (!plan) {
        plan = chooseTetrisPlan(s, mode);
      }
      if (!plan) {
        cmd = "H";
      } else if (plan.useHold) {
        cmd = "C";
        plan = { ...plan, useHold: false };
      } else if (s.current.rot !== plan.rot) {
        cmd = "U";
      } else if (s.current.x < plan.x) {
        cmd = "R";
      } else if (s.current.x > plan.x) {
        cmd = "L";
      } else {
        cmd = "H";
      }
    }

    if (cmd) {
      actions.push(`${t}:${cmd}`);
      const ev = applyTetrisCmd(s, cmd, rng);
      if (ev.locked) {
        piecesLocked++;
        if (ev.cleared === 4) tetrises++;
        else if (ev.cleared === 3) triples++;
        else if (ev.cleared === 2) doubles++;
        else if (ev.cleared === 1) singles++;
        plan = null;
      }
    }
    const tev = T.tick(s, DT, rng);
    if (tev.locked) {
      piecesLocked++;
      if (tev.cleared === 4) tetrises++;
      else if (tev.cleared === 3) triples++;
      else if (tev.cleared === 2) doubles++;
      else if (tev.cleared === 1) singles++;
      plan = null;
    }
    ticks = t + 1;
    if (s.status === "over") break;
  }

  const stateDigest = tetrisStateDigest(s);
  const actionsSha = sha256(JSON.stringify(actions));
  const payload = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: SHORT_SHA,
    level_id: `tetris_seed${seed}`,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: s.score,
    frames_or_moves: ticks,
    metric_label: "score",
    higher_is_better: true,
    agent_id: mode === "tas" ? "retro_arcade_tetris_tas_v1" : "retro_arcade_tetris_baseline_v1",
    verified_at: new Date().toISOString(),
    verified_double_run: false,
    extra: {
      subgame: "tetris",
      lines: s.lines,
      level: T.levelOf(s.lines),
      pieces_locked: piecesLocked,
      singles,
      doubles,
      triples,
      tetrises,
      game_over: s.status === "over",
      ticks,
      actions_count: actions.length,
      actions_sha256: actionsSha,
      state_digest: stateDigest,
    },
  };
  payload.determinism_hash = sha256(
    JSON.stringify({
      game_id: payload.game_id,
      commit_sha: payload.commit_sha,
      level_id: payload.level_id,
      rng_seed: payload.rng_seed,
      tick_rate_hz: payload.tick_rate_hz,
      final_score: payload.final_score,
      frames_or_moves: payload.frames_or_moves,
      actions_sha256: actionsSha,
      state_digest: stateDigest,
    })
  );
  return payload;
}

export function replayTetris(replay) {
  const rng = makeRng(replay.rng_seed);
  const s = T.createState(rng);
  const actionMap = new Map();
  for (const a of replay.actions) {
    const [tStr, cmd] = a.split(":");
    actionMap.set(Number(tStr), cmd);
  }
  for (let t = 0; t < replay.frames_or_moves; t++) {
    const cmd = actionMap.get(t);
    if (cmd) applyTetrisCmd(s, cmd, rng);
    T.tick(s, DT, rng);
    if (s.status === "over") break;
  }
  const stateDigest = tetrisStateDigest(s);
  const actionsSha = sha256(JSON.stringify(replay.actions));
  const detHash = sha256(
    JSON.stringify({
      game_id: replay.game_id,
      commit_sha: replay.commit_sha,
      level_id: replay.level_id,
      rng_seed: replay.rng_seed,
      tick_rate_hz: replay.tick_rate_hz,
      final_score: s.score,
      frames_or_moves: replay.frames_or_moves,
      actions_sha256: actionsSha,
      state_digest: stateDigest,
    })
  );
  return {
    final_score: s.score,
    lines: s.lines,
    game_over: s.status === "over",
    actions_sha256: actionsSha,
    state_digest: stateDigest,
    determinism_hash: detHash,
  };
}

// ======================= FLAPPY =======================

function flappyStateDigest(s) {
  return sha256(
    JSON.stringify({
      birdY: round4(s.birdY),
      birdVy: round4(s.birdVy),
      score: s.score,
      status: s.status,
      pipes: s.pipes.map((p) => [round4(p.x), round4(p.gapY), p.passed ? 1 : 0]),
    })
  );
}

function cloneFlappy(s) {
  return {
    birdY: s.birdY,
    birdVy: s.birdVy,
    pipes: s.pipes.map((p) => ({ ...p })),
    score: s.score,
    status: s.status,
  };
}

function nextTargetGap(s) {
  // Find first pipe whose right edge hasn't passed bird left edge
  for (const p of s.pipes) {
    if (p.x + F.PIPE_W >= F.BIRD_X - F.BIRD_R) {
      return p;
    }
  }
  return null;
}

function simulateFlappyAction(s, flapNow, horizon) {
  const sim = cloneFlappy(s);
  if (flapNow) F.flap(sim);
  for (let k = 0; k < horizon; k++) {
    sim.birdVy += 1200 * DT;
    sim.birdY += sim.birdVy * DT;
    for (const p of sim.pipes) {
      p.x -= 120 * DT;
      const inX = F.BIRD_X + F.BIRD_R > p.x && F.BIRD_X - F.BIRD_R < p.x + F.PIPE_W;
      const inGap =
        sim.birdY - F.BIRD_RY > p.gapY - F.PIPE_GAP / 2 + 2 &&
        sim.birdY + F.BIRD_RY < p.gapY + F.PIPE_GAP / 2 - 2;
      if (inX && !inGap) return { ok: false, ticks: k, y: sim.birdY };
    }
    if (sim.birdY + F.BIRD_RY >= F.H - F.GROUND_H - 2 || sim.birdY - F.BIRD_RY <= 2) {
      return { ok: false, ticks: k, y: sim.birdY };
    }
  }
  return { ok: true, ticks: horizon, y: sim.birdY };
}

export function runFlappy({ mode = "tas", seed = 42, targetScore = 100, maxTicks = 13000 } = {}) {
  const rng = makeRng(seed);
  const s = F.createState();
  const actions = [];
  let flaps = 0;
  let ticks = 0;
  let cleared = false;

  for (let t = 0; t < maxTicks; t++) {
    let doFlap = false;
    if (s.status === "ready") {
      doFlap = true;
    } else if (s.status === "playing") {
      const pipe = nextTargetGap(s);
      if (mode === "baseline") {
        // Naive fixed-threshold flapper (center + 28, flaps only when falling)
        const targetY = pipe ? pipe.gapY + 28 : F.H / 2 + 28;
        if (s.birdY > targetY && s.birdVy > 0) doFlap = true;
      } else {
        // TAS safe-corridor flapper with exact peak-clearance check (minimizes flaps while guaranteeing survival)
        const gapTop = pipe ? pipe.gapY - F.PIPE_GAP / 2 + F.BIRD_RY : 10;
        const gapBot = pipe ? pipe.gapY + F.PIPE_GAP / 2 - F.BIRD_RY : F.H - F.GROUND_H - 20;
        const targetY = pipe ? pipe.gapY + 34 : F.H / 2 + 24;
        const flapRes = simulateFlappyAction(s, true, 22);
        const coastRes = simulateFlappyAction(s, false, 16);

        if (!coastRes.ok && flapRes.ok) {
          doFlap = true;
        } else if (pipe) {
          const inZone = pipe.x - (F.BIRD_X + F.BIRD_R) < 40 && pipe.x + F.PIPE_W > F.BIRD_X - F.BIRD_R;
          if (inZone) {
            if (s.birdY > gapBot - 14 && flapRes.ok && s.birdY - 58 > gapTop) doFlap = true;
            else if (s.birdY > gapBot - 6 && s.birdVy > 0) doFlap = true;
          } else if (s.birdY > targetY && s.birdVy > 20 && flapRes.ok) {
            doFlap = true;
          }
        } else if (s.birdY > targetY && s.birdVy > 20 && flapRes.ok) {
          doFlap = true;
        }
      }
    }

    if (doFlap) {
      F.flap(s);
      actions.push(`${t}:F`);
      flaps++;
    }
    F.tick(s, DT, rng);
    ticks = t + 1;
    if (s.status === "dead") break;
    if (mode === "tas" && s.score >= targetScore) {
      cleared = true;
      break;
    }
    if (mode === "baseline" && s.score >= targetScore) {
      cleared = true;
      break;
    }
  }

  const stateDigest = flappyStateDigest(s);
  const actionsSha = sha256(JSON.stringify(actions));
  const payload = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: SHORT_SHA,
    level_id: `flappy_seed${seed}`,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: s.score,
    frames_or_moves: ticks,
    metric_label: "score",
    higher_is_better: true,
    agent_id: mode === "tas" ? "retro_arcade_flappy_tas_v1" : "retro_arcade_flappy_baseline_v1",
    verified_at: new Date().toISOString(),
    verified_double_run: false,
    extra: {
      subgame: "flappy",
      target_score: targetScore,
      cleared,
      game_over: s.status === "dead",
      deaths: s.status === "dead" ? 1 : 0,
      flaps,
      ticks,
      actions_count: actions.length,
      actions_sha256: actionsSha,
      state_digest: stateDigest,
    },
  };
  payload.determinism_hash = sha256(
    JSON.stringify({
      game_id: payload.game_id,
      commit_sha: payload.commit_sha,
      level_id: payload.level_id,
      rng_seed: payload.rng_seed,
      tick_rate_hz: payload.tick_rate_hz,
      final_score: payload.final_score,
      frames_or_moves: payload.frames_or_moves,
      actions_sha256: actionsSha,
      state_digest: stateDigest,
    })
  );
  return payload;
}

export function replayFlappy(replay) {
  const rng = makeRng(replay.rng_seed);
  const s = F.createState();
  const flapTicks = new Set();
  for (const a of replay.actions) {
    flapTicks.add(Number(a.split(":")[0]));
  }
  for (let t = 0; t < replay.frames_or_moves; t++) {
    if (flapTicks.has(t)) F.flap(s);
    F.tick(s, DT, rng);
    if (s.status === "dead") break;
  }
  const stateDigest = flappyStateDigest(s);
  const actionsSha = sha256(JSON.stringify(replay.actions));
  const detHash = sha256(
    JSON.stringify({
      game_id: replay.game_id,
      commit_sha: replay.commit_sha,
      level_id: replay.level_id,
      rng_seed: replay.rng_seed,
      tick_rate_hz: replay.tick_rate_hz,
      final_score: s.score,
      frames_or_moves: replay.frames_or_moves,
      actions_sha256: actionsSha,
      state_digest: stateDigest,
    })
  );
  return {
    final_score: s.score,
    game_over: s.status === "dead",
    actions_sha256: actionsSha,
    state_digest: stateDigest,
    determinism_hash: detHash,
  };
}

// ======================= CLI =======================
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const get = (k, def) => {
    const idx = args.indexOf(k);
    return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : def;
  };
  const game = get("--game", "breakout");
  const mode = get("--mode", "tas");
  const seed = Number(get("--seed", "42"));
  const level = Number(get("--level", "1"));
  const maxTicks = get("--max-ticks", null) ? Number(get("--max-ticks")) : undefined;
  const targetScore = Number(get("--target-score", "50"));
  const out = get("--out", null);
  const replayFile = get("--replay-file", null);

  if (game === "snake") {
    console.error("ERROR: Snake is strictly excluded from this adapter.");
    process.exit(1);
  }

  let res;
  if (replayFile) {
    const rep = JSON.parse(fs.readFileSync(replayFile, "utf-8"));
    if (rep.extra.subgame === "breakout") res = replayBreakout(rep);
    else if (rep.extra.subgame === "tetris") res = replayTetris(rep);
    else if (rep.extra.subgame === "flappy") res = replayFlappy(rep);
    else throw new Error(`Unknown subgame: ${rep.extra.subgame}`);
    console.log(JSON.stringify(res, null, 2));
  } else {
    if (game === "breakout") res = runBreakout({ mode, level, maxTicks, seed });
    else if (game === "tetris") res = runTetris({ mode, seed, maxTicks });
    else if (game === "flappy") res = runFlappy({ mode, seed, targetScore, maxTicks });
    else throw new Error(`Unknown game: ${game}`);
    if (out) {
      fs.writeFileSync(out, JSON.stringify(res, null, 2) + "\n", "utf-8");
    } else {
      console.log(JSON.stringify(res, null, 2));
    }
  }
}
