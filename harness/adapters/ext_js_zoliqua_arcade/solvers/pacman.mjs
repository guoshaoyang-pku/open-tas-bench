import * as pacmanGame from "../core/pacman/game.mjs";
import * as pacmanAuto from "../core/pacman/autopilot.mjs";
import * as pacmanGrid from "../core/pacman/grid.mjs";
import * as pacmanMaze from "../core/pacman/maze.mjs";
import * as pacmanMove from "../core/pacman/movement.mjs";
import * as pacmanPac from "../core/pacman/pacman.mjs";
import {
  PACMAN_MAX_TICKS,
  PACMAN_TARGET_LEVEL,
  PAC_DIR_TO_CODE,
} from "../adapter.mjs";

const { walls, cols, rows, tunnelRow, doorTiles } = pacmanMaze.PARSED_MAZE;
const DIRS = ["UP", "LEFT", "DOWN", "RIGHT"];

function isLive(g) {
  return g.mode === "scatter" || g.mode === "chase";
}

function legalMoves(pos) {
  const out = [];
  for (const dir of DIRS) {
    if (!pacmanPac.pacCanMove(pos, dir, walls, cols, rows, tunnelRow, doorTiles)) continue;
    out.push({ dir, next: pacmanMove.stepWithWrap(pos, dir, tunnelRow, cols) });
  }
  return out;
}

function simulateStep(state, dir) {
  return pacmanGame.advanceGame({ ...state, pacman: { ...state.pacman, nextDir: dir } });
}

function buildDanger(state, radius) {
  const d = new Set();
  for (const g of state.ghosts) {
    if (!isLive(g) || g.inHouse) continue;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.abs(dx) + Math.abs(dy) > radius) continue;
        d.add(pacmanGrid.key({ x: g.pos.x + dx, y: g.pos.y + dy }));
      }
    }
  }
  return d;
}

function bfsFirst(start, isGoal, danger, maxSteps = 999) {
  const seen = new Set([pacmanGrid.key(start)]);
  let q = [];
  for (const { dir, next } of legalMoves(start)) {
    const k = pacmanGrid.key(next);
    if (danger.has(k) || seen.has(k)) continue;
    if (isGoal(k)) return { dir, dist: 1 };
    seen.add(k);
    q.push({ pos: next, first: dir, dist: 1 });
  }
  for (let i = 0; i < q.length; i++) {
    const cur = q[i];
    if (cur.dist >= maxSteps) continue;
    for (const { next } of legalMoves(cur.pos)) {
      const k = pacmanGrid.key(next);
      if (danger.has(k) || seen.has(k)) continue;
      if (isGoal(k)) return { dir: cur.first, dist: cur.dist + 1 };
      seen.add(k);
      q.push({ pos: next, first: cur.first, dist: cur.dist + 1 });
    }
  }
  return null;
}

function parameterizedChoose(state, cfg) {
  const danger = buildDanger(state, cfg.dangerRadius);
  // 1. Hunt frightened ghost if enough time and close enough
  if (state.frightenedTimer >= cfg.huntMinTicks) {
    const fSet = new Set();
    for (const g of state.ghosts) {
      if (g.mode === "frightened") fSet.add(pacmanGrid.key(g.pos));
    }
    if (fSet.size > 0) {
      const res = bfsFirst(state.pacman.pos, (k) => fSet.has(k), danger, Math.min(cfg.huntMaxSteps, state.frightenedTimer - 1));
      if (res) {
        const ns = simulateStep(state, res.dir);
        if (ns.status !== "dying" && ns.status !== "gameOver") return res.dir;
      }
    }
  }

  // 2. Shortest safe path to nearest pellet or power pellet
  const pelletGoal = (k) => state.pellets.has(k) || state.powerPellets.has(k);
  const res = bfsFirst(state.pacman.pos, pelletGoal, danger, 999);
  if (res) {
    const ns = simulateStep(state, res.dir);
    if (ns.status !== "dying" && ns.status !== "gameOver") return res.dir;
  }

  // 3. Fallback to safe move from upstream autopilot (never die!)
  const autoDir = pacmanAuto.chooseDirection(state);
  const nsAuto = simulateStep(state, autoDir);
  if (nsAuto.status !== "dying" && nsAuto.status !== "gameOver") return autoDir;

  // 4. Last resort: any non-dying move maximizing ghost distance
  let bestDir = autoDir;
  let bestDist = -1;
  for (const { dir } of legalMoves(state.pacman.pos)) {
    const ns = simulateStep(state, dir);
    if (ns.status === "dying" || ns.status === "gameOver") continue;
    let minD = 999;
    for (const g of ns.ghosts) {
      if (!isLive(g) || g.inHouse) continue;
      const d = Math.abs(g.pos.x - ns.pacman.pos.x) + Math.abs(g.pos.y - ns.pacman.pos.y);
      if (d < minD) minD = d;
    }
    if (minD > bestDist) {
      bestDist = minD;
      bestDir = dir;
    }
  }
  return bestDir;
}

function rolloutPolicy(cfg, targetLevel) {
  let state = pacmanGame.createInitialState({ status: "running" });
  const actions = [];
  let deaths = 0;
  let cleared = false;

  for (let tick = 0; tick < PACMAN_MAX_TICKS; tick++) {
    if (state.status === "gameOver" || state.level > targetLevel) break;
    if (state.status === "levelClear" && state.level >= targetLevel) {
      cleared = true;
      break;
    }
    let dir = "NONE";
    if (state.status === "running") dir = parameterizedChoose(state, cfg);
    actions.push(PAC_DIR_TO_CODE[dir] ?? 0);
    const prevStatus = state.status;
    state = pacmanGame.advanceGame(
      state.status === "running" ? { ...state, pacman: { ...state.pacman, nextDir: dir } } : state
    );
    if (prevStatus === "running" && state.status === "dying") deaths++;
    if (state.status === "levelClear" && state.level >= targetLevel) {
      cleared = true;
      break;
    }
  }
  return { actions, score: state.score, ticks: actions.length, deaths, cleared };
}

export function solvePacman(agentId, seed, targetLevel = PACMAN_TARGET_LEVEL) {
  const t0 = performance.now();

  if (agentId === "baseline_noop" || agentId === "builtin_autopilot") {
    let state = pacmanGame.createInitialState({ status: "running" });
    const actions = [];
    for (let tick = 0; tick < PACMAN_MAX_TICKS; tick++) {
      if (state.status === "gameOver" || state.level > targetLevel) break;
      if (state.status === "levelClear" && state.level >= targetLevel) break;
      let dir = "NONE";
      if (state.status === "running") {
        dir = agentId === "baseline_noop" ? "NONE" : pacmanAuto.chooseDirection(state);
      }
      actions.push(PAC_DIR_TO_CODE[dir] ?? 0);
      state = pacmanGame.advanceGame(
        state.status === "running" ? { ...state, pacman: { ...state.pacman, nextDir: dir } } : state
      );
      if (state.status === "levelClear" && state.level >= targetLevel) break;
    }
    return { actions, elapsedSec: (performance.now() - t0) / 1000 };
  }

  // TAS policy search over dangerRadius × huntMinTicks × huntMaxSteps
  // Objective: 0 deaths, level cleared, highest score, then fastest ticks
  let best = null;
  for (const dangerRadius of [1, 2]) {
    for (const huntMinTicks of [2, 4, 6, 8]) {
      for (const huntMaxSteps of [10, 14, 18, 22, 28]) {
        const res = rolloutPolicy({ dangerRadius, huntMinTicks, huntMaxSteps }, targetLevel);
        if (!res.cleared || res.deaths > 0) continue;
        if (
          !best ||
          res.score > best.score ||
          (res.score === best.score && res.ticks < best.ticks)
        ) {
          best = res;
        }
      }
    }
  }
  return { actions: best ? best.actions : [], elapsedSec: (performance.now() - t0) / 1000 };
}
