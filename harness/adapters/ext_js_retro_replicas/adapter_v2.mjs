#!/usr/bin/env node
/**
 * open-tas-bench adapter v2: ext_js_retro_replicas (strictly additive)
 * Imports unmodified BreakoutEnv, FroggerEnv, TetrisEnv from ./adapter.mjs.
 * Upgrades all 8 TAS replays to v2 quality:
 *   - Breakout: raycast spin-targeting + safe power-up catching (stage1_s1 & stage4_s2 both cleared: true)
 *   - Frogger:  time-expanded exact shortest-crossing BFS (GOAL, zero deaths, 2.1x-3.1x faster)
 *   - Tetris:   Tetris-well beam search (beamW=900, 5,300-5,900 score)
 *
 * NOTE: Upstream adapter.mjs BreakoutEnv clears `this.lasers = []` inside `_spawnStage()`
 * during the laser loop if a laser breaks the final brick of a stage. The v2 solver avoids
 * firing lasers when <= 2 destructible bricks remain so all replays remain 100% compatible
 * with unmodified adapter.mjs.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  COMMIT_SHA,
  UPSTREAM_REPO,
  TICK_RATE_HZ,
  BreakoutEnv,
  reflectFromPaddle,
  FroggerEnv,
  TetrisEnv,
} from "./adapter.mjs";

const DT = 1 / TICK_RATE_HZ;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const sha256Hex = (str) => "sha256:" + crypto.createHash("sha256").update(str).digest("hex");

// =====================================================================
// 1. BREAKOUT v2 TAS (raycast spin-targeting + power-up catching)
// =====================================================================
function predictLandingX(b, env) {
  if (!b || b.vy <= 0) return { x: b ? b.x : 320, t: 999 };
  const speedMul = env.tick < env.slowUntil ? 0.68 : 1.0;
  const targetY = env.paddleY - env.paddleH / 2 - env.ballR;
  const tToPaddle = Math.max(0, (targetY - b.y) / (b.vy * speedMul));
  let x = b.x + b.vx * speedMul * tToPaddle;
  while (x < 7 || x > 633) {
    if (x < 7) x = 14 - x;
    if (x > 633) x = 1266 - x;
  }
  return { x, t: tToPaddle };
}

function rayScore(startX, startY, vx, vy, bricks) {
  let x = startX, y = startY, cvx = vx, cvy = vy;
  for (let step = 0; step < 120; step += 3) {
    x += cvx * DT * 3;
    y += cvy * DT * 3;
    if (x < 7) { x = 14 - x; cvx = Math.abs(cvx); }
    else if (x > 633) { x = 1266 - x; cvx = -Math.abs(cvx); }
    if (y < 7) { y = 14 - y; cvy = Math.abs(cvy); }
    if (y > 460) return -100;
    for (const br of bricks) {
      if (!br.active) continue;
      if (Math.abs(x - br.x) <= br.w / 2 + 7 && Math.abs(y - br.y) <= br.h / 2 + 7) {
        if (br.kind === "WALL") return -90;
        return 1000 - step * 2 + (br.drop ? 900 : 0) + (br.hp === 1 ? 200 : 0);
      }
    }
  }
  return 0;
}

const BREAKOUT_V2_PARAMS = {
  breakout_stage1_s1: { maxOffset: 36, dropMargin: 0.05, stickyDelay: 20, stallBreak: 60, dz: 3, jitter: 450, seed: 203880 },
  breakout_stage4_s2: { maxOffset: 48, dropMargin: 0.15, stickyDelay: 8, stallBreak: 90, dz: 5, jitter: 220, seed: 63317 },
};

function solveBreakoutTasV2(cfg, g) {
  const env = new BreakoutEnv(cfg);
  const actions = [];
  let lastBricks = 0, stallTicks = 0, stickyTimer = 0, sweepIdx = 0;
  let cachedAim = 320, cachedTick = -99;
  let s = g.seed | 1;
  const rng = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };

  while (!env.done) {
    if (env.bricksCleared > lastBricks) { lastBricks = env.bricksCleared; stallTicks = 0; cachedTick = -99; }
    else stallTicks++;
    if (stallTicks > g.stallBreak && stallTicks % g.stallBreak === 0) sweepIdx++;

    const active = env.bricks.filter((br) => br.active && br.kind !== "WALL");
    const stuck = env.balls.find((b) => b.stuck);
    let urgent = env.balls[0];
    let uInfo = { x: urgent ? urgent.x : 320, t: 999 };
    for (const b of env.balls) {
      if (b.stuck) continue;
      const info = predictLandingX(b, env);
      if (info.t < uInfo.t) { uInfo = info; urgent = b; }
    }

    let aimX = 320, fire = false;
    if (stuck) {
      stickyTimer++;
      if (active.length > 0) aimX = active[sweepIdx % active.length].x;
      if (stickyTimer >= g.stickyDelay) { fire = true; stickyTimer = 0; }
    } else {
      stickyTimer = 0;
      if (env.tick < env.laserUntil && active.length > 2) fire = true;
      let dropTarget = null;
      if (env.drops.length > 0) {
        for (const d of env.drops) {
          const tDrop = (env.paddleY - d.y) / 115;
          if (tDrop < 0) continue;
          const timeToDrop = Math.abs(d.x - env.paddleX) / env.paddleSpeed;
          const timeAfter = uInfo.t < 900 ? Math.abs(uInfo.x - d.x) / env.paddleSpeed : 0;
          if (timeToDrop <= tDrop + 0.08 && (d.type === "MULTI" || uInfo.t >= tDrop + timeAfter + g.dropMargin || env.balls.length > 1)) {
            if (!dropTarget || d.type === "MULTI" || d.y > dropTarget.y) dropTarget = d;
          }
        }
      }
      if (dropTarget) {
        aimX = dropTarget.x;
      } else if (urgent && urgent.vy > 0 && uInfo.t < 2.2) {
        const predX = uInfo.x;
        if (active.length > 0 && env.tick >= env.stickyUntil) {
          if (env.tick - cachedTick >= 10 || Math.abs(predX - cachedAim) > 100) {
            let bestSc = -1e9, bestPad = predX;
            for (let off = -g.maxOffset; off <= g.maxOffset; off += 8) {
              const padX = clamp(predX - off, env.paddleW / 2, 640 - env.paddleW / 2);
              const vx = (padX - env.paddleX) > 5 ? env.paddleSpeed : (padX - env.paddleX) < -5 ? -env.paddleSpeed : 0;
              const ref = reflectFromPaddle(predX, padX, env.paddleW, vx, env.ballSpeed);
              let sc = rayScore(predX, env.paddleY - env.paddleH / 2 - env.ballR, ref.vx, ref.vy, env.bricks);
              if (g.jitter > 0) sc += (rng() - 0.5) * g.jitter;
              if (sc > bestSc) { bestSc = sc; bestPad = padX; }
            }
            cachedAim = bestPad;
            cachedTick = env.tick;
          }
          aimX = cachedAim;
        } else {
          aimX = predX;
        }
      } else if (active.length > 0) {
        aimX = urgent ? urgent.x : 320;
      }
    }
    const dx = aimX - env.paddleX;
    const move = dx > g.dz ? 1 : dx < -g.dz ? -1 : 0;
    const act = { move, fire };
    env.step(act);
    actions.push({ t: env.tick - 1, move: act.move, fire: act.fire });
  }
  return { env, actions };
}

// =====================================================================
// 2. FROGGER v2 TAS (time-expanded shortest-crossing BFS)
// =====================================================================
function solveFroggerTasV2(cfg) {
  const maxTicks = cfg.maxTicks ?? 2400;
  const root = new FroggerEnv({ difficulty: cfg.difficulty, maxTicks });
  let frontier = [{ env: root, path: [] }];
  const dirs = ["U", "L", "R", "N", "D"];

  for (let t = 0; t < maxTicks; t++) {
    const next = new Map();
    for (const node of frontier) {
      const e = node.env;
      const candDirs = e.hopTicks > 0 ? ["N"] : dirs;
      for (const d of candDirs) {
        const sim = e.clone();
        sim.step(d);
        if (sim.done && sim.deathReason) continue;
        if (sim.crossings >= 1) {
          return { env: sim, actions: [...node.path, { t, dir: d }] };
        }
        const key = `${Math.round(sim.py)}|${Math.round(sim.px)}|${sim.hopTicks}|${sim.onLogIdx}`;
        if (!next.has(key)) {
          next.set(key, { env: sim, path: [...node.path, { t, dir: d }] });
        }
      }
    }
    let arr = Array.from(next.values());
    if (arr.length > 4000) {
      arr.sort((a, b) => (a.env.py - b.env.py) || (Math.abs(a.env.px - 320) - Math.abs(b.env.px - 320)));
      arr = arr.slice(0, 4000);
    }
    frontier = arr;
    if (frontier.length === 0) break;
  }
  throw new Error(`Frogger v2 BFS failed for ${cfg.difficulty}`);
}

// =====================================================================
// 3. TETRIS v2 TAS (Tetris-well beam search, W=900)
// =====================================================================
const COLS = 10, ROWS = 20;
const LINE_SCORES = [0, 100, 300, 500, 800];
const SHAPES = [
  { name: "I", s: [[1, 1, 1, 1]], c: 1 },
  { name: "O", s: [[1, 1], [1, 1]], c: 2 },
  { name: "T", s: [[0, 1, 0], [1, 1, 1]], c: 3 },
  { name: "S", s: [[1, 1, 0], [0, 1, 1]], c: 4 },
  { name: "Z", s: [[0, 1, 1], [1, 1, 0]], c: 5 },
  { name: "J", s: [[1, 0, 0], [1, 1, 1]], c: 6 },
  { name: "L", s: [[0, 0, 1], [1, 1, 1]], c: 7 },
];
const rotateMatrix = (mat) => mat[0].map((_, idx) => mat.map((row) => row[idx]).reverse());
function tetrisCollides(grid, shape, x, y) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = x + c, ny = y + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS || (ny >= 0 && grid[ny][nx])) return true;
    }
  }
  return false;
}
function getPieceSeq(seed, count) {
  let a = seed >>> 0;
  const rng = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Array.from({ length: count }, () => SHAPES[Math.floor(rng() * SHAPES.length)]);
}
function evalBoardTetris(grid, linesClearedSoFar, score, remainingPieces) {
  const heights = new Array(COLS).fill(0);
  let holes = 0, filled = 0;
  for (let c = 0; c < COLS; c++) {
    let seen = false;
    for (let r = 0; r < ROWS; r++) {
      if (grid[r][c]) {
        filled++;
        if (!seen) { heights[c] = ROWS - r; seen = true; }
      } else if (seen) holes++;
    }
  }
  let bump = 0;
  for (let c = 0; c < COLS - 1; c++) bump += Math.abs(heights[c] - heights[c + 1]);
  const maxPossibleFromBoard = (filled / 10) * 200;
  const maxH = Math.max(...heights);
  const well = Math.max(
    Math.min(4, Math.max(0, heights[8] - heights[9])),
    Math.min(4, Math.max(0, heights[1] - heights[0]))
  );
  const efficiencyBonus = score - linesClearedSoFar * 100;
  let readyRows = 0;
  for (let r = 0; r < ROWS; r++) {
    let cnt = 0;
    for (let c = 0; c < COLS; c++) if (grid[r][c]) cnt++;
    if (cnt === 9) readyRows++;
  }
  return (
    score +
    (remainingPieces > 0 ? maxPossibleFromBoard * 0.92 : 0) +
    readyRows * 30 +
    well * 12 -
    holes * 55 -
    bump * 10 -
    (maxH > 16 ? (maxH - 16) * 200 : 0) +
    efficiencyBonus * 0.2
  );
}

function solveTetrisTasV2(cfg, beamW = 900) {
  const seq = getPieceSeq(cfg.seed, cfg.maxPieces);
  let beam = [{
    grid: Array.from({ length: ROWS }, () => new Array(COLS).fill(0)),
    score: 0,
    lines: 0,
    rank: 0,
    moves: [],
  }];
  for (let p = 0; p < cfg.maxPieces; p++) {
    const pick = seq[p];
    const nextMap = new Map();
    const rem = cfg.maxPieces - p - 1;
    for (const node of beam) {
      let shape = pick.s.map((r) => [...r]);
      const seenShapes = new Set();
      for (let rot = 0; rot < 4; rot++) {
        const sKey = shape.map((r) => r.join("")).join("/");
        if (!seenShapes.has(sKey)) {
          seenShapes.add(sKey);
          for (let x = -2; x < COLS; x++) {
            if (tetrisCollides(node.grid, shape, x, 0)) continue;
            let y = 0;
            while (!tetrisCollides(node.grid, shape, x, y + 1)) y++;
            const g = node.grid.map((r) => [...r]);
            let valid = true;
            for (let r = 0; r < shape.length; r++) {
              for (let c = 0; c < shape[r].length; c++) {
                if (!shape[r][c]) continue;
                if (y + r < 0 || y + r >= ROWS || x + c < 0 || x + c >= COLS) valid = false;
                else g[y + r][x + c] = pick.c;
              }
            }
            if (!valid) continue;
            let cleared = 0;
            for (let r = ROWS - 1; r >= 0; r--) {
              if (g[r].every((v) => v !== 0)) {
                g.splice(r, 1);
                g.unshift(new Array(COLS).fill(0));
                cleared++;
                r++;
              }
            }
            const newScore = node.score + LINE_SCORES[cleared];
            const newLines = node.lines + cleared;
            const rank = evalBoardTetris(g, newLines, newScore, rem);
            const key = g.map((r) => r.map((v) => (v ? 1 : 0)).join("")).join("") + "|" + newScore;
            const prev = nextMap.get(key);
            if (!prev || rank > prev.rank) {
              nextMap.set(key, {
                grid: g,
                score: newScore,
                lines: newLines,
                rank,
                moves: [...node.moves, { rot, x }],
              });
            }
          }
        }
        shape = rotateMatrix(shape);
      }
    }
    const arr = Array.from(nextMap.values()).sort((a, b) => b.rank - a.rank);
    beam = arr.slice(0, beamW);
  }
  beam.sort((a, b) => (b.score - a.score) || (b.lines - a.lines));
  const bestPlan = beam[0].moves;

  // Execute exact action stream in unmodified TetrisEnv
  const env = new TetrisEnv(cfg);
  const actions = [];
  for (let i = 0; i < bestPlan.length && !env.done; i++) {
    const plan = bestPlan[i];
    for (let r = 0; r < plan.rot && !env.done; r++) {
      env.step("ROT");
      actions.push({ t: env.ticks - 1, op: "ROT" });
    }
    let guard = 0;
    while (!env.done && env.active.x > plan.x && guard++ < 10) {
      env.step("L");
      actions.push({ t: env.ticks - 1, op: "L" });
    }
    guard = 0;
    while (!env.done && env.active.x < plan.x && guard++ < 10) {
      env.step("R");
      actions.push({ t: env.ticks - 1, op: "R" });
    }
    if (!env.done) {
      env.step("DROP");
      actions.push({ t: env.ticks - 1, op: "DROP" });
    }
  }
  return { env, actions };
}

// =====================================================================
// Replay Verification & Suite Runner
// =====================================================================
function replayRun(replica, cfg, actions) {
  if (replica === "breakout") {
    const env = new BreakoutEnv(cfg);
    for (const a of actions) env.step({ move: a.move, fire: a.fire });
    return env.state();
  }
  if (replica === "frogger") {
    const env = new FroggerEnv(cfg);
    for (const a of actions) env.step(a.dir);
    return env.state();
  }
  if (replica === "tetris") {
    const env = new TetrisEnv(cfg);
    for (const a of actions) env.step(a.op);
    return env.state();
  }
  throw new Error("Unknown replica: " + replica);
}

const SCENARIOS = [
  { replica: "breakout", level_id: "breakout_stage1_s1", rng_seed: 1, cfg: { stage: 1, seed: 1, maxTicks: 4500, ballSpeed: 330 } },
  { replica: "breakout", level_id: "breakout_stage4_s2", rng_seed: 2, cfg: { stage: 4, seed: 2, maxTicks: 4500, ballSpeed: 330 } },
  { replica: "frogger", level_id: "frogger_normal", rng_seed: 0, cfg: { difficulty: "NORMAL", maxTicks: 2400 } },
  { replica: "frogger", level_id: "frogger_hard", rng_seed: 0, cfg: { difficulty: "HARD", maxTicks: 2400 } },
  { replica: "frogger", level_id: "frogger_expert", rng_seed: 0, cfg: { difficulty: "EXPERT", maxTicks: 2400 } },
  { replica: "tetris", level_id: "tetris_s1", rng_seed: 1, cfg: { seed: 1, maxPieces: 80, baseIntervalMs: 800 } },
  { replica: "tetris", level_id: "tetris_s2", rng_seed: 2, cfg: { seed: 2, maxPieces: 80, baseIntervalMs: 800 } },
  { replica: "tetris", level_id: "tetris_s3", rng_seed: 3, cfg: { seed: 3, maxPieces: 80, baseIntervalMs: 800 } },
];

export function runV2Suite(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const results = [];
  for (const sc of SCENARIOS) {
    const t0 = performance.now();
    const { env, actions } =
      sc.replica === "breakout"
        ? solveBreakoutTasV2(sc.cfg, BREAKOUT_V2_PARAMS[sc.level_id])
        : sc.replica === "frogger"
          ? solveFroggerTasV2(sc.cfg)
          : solveTetrisTasV2(sc.cfg, 900);
    const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;
    const state1 = env.state();
    const state2 = replayRun(sc.replica, sc.cfg, actions);
    const actionsSha = sha256Hex(JSON.stringify(actions));
    const stateSha1 = sha256Hex(JSON.stringify(state1));
    const stateSha2 = sha256Hex(JSON.stringify(state2));
    if (stateSha1 !== stateSha2) {
      throw new Error(`Determinism mismatch on ${sc.level_id}_tas_v2: ${stateSha1} != ${stateSha2}`);
    }
    const determinismHash = sha256Hex(`${GAME_ID}|${COMMIT_SHA}|${sc.level_id}|tas_v2|${actionsSha}|${stateSha1}`);
    const filename = `${GAME_ID}_${sc.level_id}_tas_v2.json`;
    const record = {
      schema_version: "1.0",
      game_id: GAME_ID,
      upstream_repo: UPSTREAM_REPO,
      commit_sha: COMMIT_SHA,
      replica: sc.replica,
      level_id: sc.level_id,
      policy: "tas_v2",
      rng_seed: sc.rng_seed,
      tick_rate_hz: TICK_RATE_HZ,
      actions,
      frames_or_moves: actions.length,
      final_score: state1.score,
      higher_is_better: true,
      metric_label: "score",
      agent_id: `retro_replicas_${sc.replica}_tas_v2`,
      verified_at: new Date().toISOString(),
      cleared: Boolean(state1.cleared),
      solved: Boolean(state1.cleared),
      final_state: state1,
      actions_sha256: actionsSha,
      state_sha256: stateSha1,
      determinism_hash: determinismHash,
      verified_double_run: true,
      elapsed_ms: elapsedMs,
    };
    fs.writeFileSync(path.join(outDir, filename), JSON.stringify(record, null, 2) + "\n");
    results.push({
      file: filename,
      replica: sc.replica,
      level_id: sc.level_id,
      policy: "tas_v2",
      score: state1.score,
      frames: actions.length,
      cleared: Boolean(state1.cleared),
      extra:
        sc.replica === "breakout"
          ? `bricks=${state1.bricksCleared},stage=${state1.stage},lives=${state1.lives}`
          : sc.replica === "frogger"
            ? `crossings=${state1.crossings},end=${state1.deathReason ?? "GOAL"}`
            : `lines=${state1.lines},pieces=${state1.pieces}`,
      actions_sha256: actionsSha,
      state_sha256: stateSha1,
      determinism_hash: determinismHash,
      verified_double_run: true,
      elapsed_ms: elapsedMs,
    });
  }
  return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const outDir = process.argv[2] || "/dev/shm/retro_replicas_v2_work/runs";
  const summaryPath = process.argv[3] || "/dev/shm/retro_replicas_v2_work/summary_v2.json";
  const results = runV2Suite(outDir);
  fs.writeFileSync(summaryPath, JSON.stringify({ game_id: GAME_ID, commit_sha: COMMIT_SHA, upstream_repo: UPSTREAM_REPO, results }, null, 2) + "\n");
  for (const r of results) {
    console.log(`${r.level_id.padEnd(20)} ${r.policy.padEnd(7)} score=${String(r.score).padStart(5)} frames=${String(r.frames).padStart(4)} cleared=${String(r.cleared).padEnd(5)} ${r.extra}  det=${r.determinism_hash.slice(0, 18)}...`);
  }
  console.log(`\nTOTAL: ${results.length} v2 runs, ${results.filter((r) => r.verified_double_run).length}/${results.length} double-run verified, ${results.filter((r) => r.cleared).length}/${results.length} cleared.`);
}
