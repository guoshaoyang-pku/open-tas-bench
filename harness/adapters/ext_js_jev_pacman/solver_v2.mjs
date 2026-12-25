import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import {
  DIR_TO_CODE,
  DIRS,
  DEFAULT_MAX_TICKS,
  buildSubmissionRecord,
  cloneState,
  loadEngine,
  verifyDoubleRun,
  replayActions,
} from "./adapter.mjs";

const __filename = fileURLToPath(import.meta.url);

// ---------- Graph / APSP ----------
function buildAPSP(maze) {
  const { width, height } = maze;
  const total = width * height;
  const dist = new Int16Array(total * total);
  dist.fill(-1);
  const dirs = [
    [0, -1],
    [-1, 0],
    [0, 1],
    [1, 0],
  ];
  const walkable = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (maze.isPacmanWalkable(x, y)) walkable.push(y * width + x);
    }
  }
  const q = new Int32Array(total);
  for (const src of walkable) {
    const rowOff = src * total;
    dist[rowOff + src] = 0;
    let head = 0;
    let tail = 0;
    q[tail++] = src;
    while (head < tail) {
      const cur = q[head++];
      const cx = cur % width;
      const cy = (cur - cx) / width;
      const nd = dist[rowOff + cur] + 1;
      for (let i = 0; i < 4; i += 1) {
        const nx = cx + dirs[i][0];
        const ny = cy + dirs[i][1];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        if (!maze.isPacmanWalkable(nx, ny)) continue;
        const ni = ny * width + nx;
        if (dist[rowOff + ni] === -1) {
          dist[rowOff + ni] = nd;
          q[tail++] = ni;
        }
      }
    }
  }

  const deg = new Uint8Array(total);
  for (const u of walkable) {
    const x = u % width;
    const y = (u - x) / width;
    let d = 0;
    for (let i = 0; i < 4; i += 1) {
      const nx = x + dirs[i][0];
      const ny = y + dirs[i][1];
      if (maze.isPacmanWalkable(nx, ny)) d += 1;
    }
    deg[u] = d;
  }

  // Precompute legal dirs per tile
  const legalByIdx = new Array(total);
  for (let u = 0; u < total; u += 1) {
    const x = u % width;
    const y = (u - x) / width;
    const list = [];
    for (const dir of DIRS) {
      const dx = dir === "LEFT" ? -1 : dir === "RIGHT" ? 1 : 0;
      const dy = dir === "UP" ? -1 : dir === "DOWN" ? 1 : 0;
      if (maze.isPacmanWalkable(x + dx, y + dy)) list.push(dir);
    }
    legalByIdx[u] = list;
  }

  const idxOfKey = (key) => {
    const comma = key.indexOf(",");
    const x = Number(key.slice(0, comma));
    const y = Number(key.slice(comma + 1));
    return y * width + x;
  };

  return {
    width,
    height,
    total,
    dist,
    deg,
    walkable,
    legalByIdx,
    d: (a, b) => dist[a * total + b],
    idx: (x, y) => y * width + x,
    idxOfKey,
  };
}

function stepTile(tile, dir) {
  if (dir === "LEFT") return { x: tile.x - 1, y: tile.y };
  if (dir === "RIGHT") return { x: tile.x + 1, y: tile.y };
  if (dir === "UP") return { x: tile.x, y: tile.y - 1 };
  return { x: tile.x, y: tile.y + 1 };
}

function oppDir(dir) {
  if (dir === "UP") return "DOWN";
  if (dir === "DOWN") return "UP";
  if (dir === "LEFT") return "RIGHT";
  return "LEFT";
}

function mulberry32(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- Static TSP Tour Generator ----------
function buildStaticTour(maze, apsp, seed, iters = 180000) {
  const rng = mulberry32(seed);
  const start = apsp.idx(maze.pacmanSpawn.x, maze.pacmanSpawn.y);
  const nodes = [];
  for (const p of maze.initialPellets) nodes.push(apsp.idx(p.x, p.y));
  for (const p of maze.initialPowerPellets) nodes.push(apsp.idx(p.x, p.y));

  // Nearest-neighbor initialization
  const rem = new Set(nodes);
  const tour = [];
  let cur = start;
  while (rem.size > 0) {
    let bestD = 1e9;
    let ties = [];
    for (const u of rem) {
      const dd = apsp.d(cur, u);
      if (dd < bestD) { bestD = dd; ties = [u]; }
      else if (dd === bestD) ties.push(u);
    }
    const pick = ties[Math.floor(rng() * ties.length)];
    tour.push(pick);
    rem.delete(pick);
    cur = pick;
  }

  const M = tour.length;
  let curLen = apsp.d(start, tour[0]);
  for (let i = 0; i < M - 1; i += 1) curLen += apsp.d(tour[i], tour[i + 1]);
  let bestTour = tour.slice();
  let bestLen = curLen;

  for (let it = 0; it < iters; it += 1) {
    const temp = 2.0 * Math.pow(0.01 / 2.0, it / iters);
    if (rng() < 0.65) {
      let i = Math.floor(rng() * M);
      let j = Math.floor(rng() * M);
      if (i > j) { const tmp = i; i = j; j = tmp; }
      if (i === j) continue;
      const before =
        (i === 0 ? apsp.d(start, tour[i]) : apsp.d(tour[i - 1], tour[i])) +
        (j === M - 1 ? 0 : apsp.d(tour[j], tour[j + 1]));
      const after =
        (i === 0 ? apsp.d(start, tour[j]) : apsp.d(tour[i - 1], tour[j])) +
        (j === M - 1 ? 0 : apsp.d(tour[i], tour[j + 1]));
      const delta = after - before;
      if (delta <= 0 || rng() < Math.exp(-delta / temp)) {
        let l = i;
        let r = j;
        while (l < r) {
          const tmp = tour[l];
          tour[l] = tour[r];
          tour[r] = tmp;
          l += 1;
          r -= 1;
        }
        curLen += delta;
        if (curLen < bestLen) {
          bestLen = curLen;
          bestTour = tour.slice();
        }
      }
    } else {
      const i = Math.floor(rng() * M);
      const j = Math.floor(rng() * M);
      if (i === j) continue;
      const node = tour[i];
      const prevI = i === 0 ? start : tour[i - 1];
      const nextI = i === M - 1 ? -1 : tour[i + 1];
      const removeDelta =
        (nextI === -1 ? 0 : apsp.d(prevI, nextI)) -
        apsp.d(prevI, node) -
        (nextI === -1 ? 0 : apsp.d(node, nextI));
      tour.splice(i, 1);
      const nj = j > i ? j - 1 : j;
      const prevJ = nj === 0 ? start : tour[nj - 1];
      const nextJ = nj === M - 1 ? -1 : tour[nj];
      const insertDelta =
        apsp.d(prevJ, node) +
        (nextJ === -1 ? 0 : apsp.d(node, nextJ)) -
        (nextJ === -1 ? 0 : apsp.d(prevJ, nextJ));
      const delta = removeDelta + insertDelta;
      if (delta <= 0 || rng() < Math.exp(-delta / temp)) {
        tour.splice(nj, 0, node);
        curLen += delta;
        if (curLen < bestLen) {
          bestLen = curLen;
          bestTour = tour.slice();
        }
      } else {
        tour.splice(i, 0, node);
      }
    }
  }

  return { tour: bestTour, len: bestLen };
}

// ---------- Ghost helpers ----------
function activeDangerousGhosts(state, apsp) {
  const list = [];
  for (const g of state.ghosts) {
    if (g.mode === "CHASE" || g.mode === "SCATTER") {
      const gx = Math.floor(g.position.x);
      const gy = Math.floor(g.position.y);
      const gi = apsp.idx(gx, gy);
      const nextG = stepTile({ x: gx, y: gy }, g.direction);
      const ngi =
        nextG.x >= 0 && nextG.y >= 0 && nextG.x < apsp.width && nextG.y < apsp.height &&
        state.maze.isGhostWalkable(nextG.x, nextG.y)
          ? apsp.idx(nextG.x, nextG.y)
          : gi;
      list.push({ ghost: g, idx: gi, nextIdx: ngi, x: gx, y: gy });
    }
  }
  return list;
}

function activeFrightenedGhosts(state, apsp) {
  const list = [];
  for (const g of state.ghosts) {
    if (g.mode === "FRIGHTENED") {
      const gx = Math.floor(g.position.x);
      const gy = Math.floor(g.position.y);
      list.push({ ghost: g, idx: apsp.idx(gx, gy), x: gx, y: gy });
    }
  }
  return list;
}

function ghostDistFrom(apsp, tileIdx, g) {
  const d = apsp.d(tileIdx, g.idx);
  if (d >= 0) return d;
  const tx = tileIdx % apsp.width;
  const ty = (tileIdx - tx) / apsp.width;
  return Math.abs(tx - g.x) + Math.abs(ty - g.y);
}

function isMoveSafe(engineCtx, state, dir, apsp, horizonTicks = 30) {
  const { engine, types } = engineCtx;
  const sim = cloneState(state);
  const startLives = sim.lives;
  engine.requestDirection(sim, dir);
  for (let t = 0; t < horizonTicks; t += 1) {
    const events = engine.stepGame(sim, types.FIXED_DT_MS);
    if (sim.lives < startLives) return false;
    for (const ev of events) {
      if (ev.type === "LEVEL_CLEARED") return true;
    }
    const tx = sim.pacman.tile.x;
    const ty = sim.pacman.tile.y;
    const legal = apsp.legalByIdx[apsp.idx(tx, ty)];
    if (
      legal.length >= 2 &&
      Math.abs(sim.pacman.position.x - (tx + 0.5)) + Math.abs(sim.pacman.position.y - (ty + 0.5)) < 0.08
    ) {
      const danger = activeDangerousGhosts(sim, apsp);
      if (danger.length > 0) {
        let bestD = legal[0];
        let bestG = -1;
        for (const d2 of legal) {
          const n2 = stepTile(sim.pacman.tile, d2);
          const n2i = apsp.idx(n2.x, n2.y);
          let minG = 999;
          for (const g of danger) {
            const gd = ghostDistFrom(apsp, n2i, g);
            if (gd < minG) minG = gd;
          }
          if (minG > bestG) {
            bestG = minG;
            bestD = d2;
          }
        }
        engine.requestDirection(sim, bestD);
      }
    }
  }
  return sim.lives === startLives;
}

// ---------- Route-guided TAS Policy ----------
function runTourGuided(engineCtx, seed, tour, params, maxTicks = 5000) {
  const { engine, types } = engineCtx;
  const state = engine.createGame({ seed });
  engine.startGame(state);
  const apsp = buildAPSP(state.maze);

  // Build tour order map
  const orderOf = new Int16Array(apsp.total);
  orderOf.fill(-1);
  for (let i = 0; i < tour.length; i += 1) orderOf[tour[i]] = i;

  const actions = [];
  let won = false;
  let deaths = 0;
  let powerPelletsEaten = 0;
  let lastDecisionKey = "";
  let tourPtr = 0;

  for (let t = 0; t < maxTicks; t += 1) {
    const cx = state.pacman.tile.x + 0.5;
    const cy = state.pacman.tile.y + 0.5;
    const distC = Math.abs(state.pacman.position.x - cx) + Math.abs(state.pacman.position.y - cy);
    const key = `${state.pacman.tile.x},${state.pacman.tile.y},${state.epoch}`;

    // Advance tourPtr past already-eaten pellets
    while (tourPtr < tour.length) {
      const u = tour[tourPtr];
      const ux = u % apsp.width;
      const uy = (u - ux) / apsp.width;
      const k = `${ux},${uy}`;
      if (state.pellets.has(k) || state.powerPellets.has(k)) break;
      tourPtr += 1;
    }

    let code = ".";
    if ((distC < 0.12 && key !== lastDecisionKey) || t === 0) {
      const tile = state.pacman.tile;
      const curIdx = apsp.idx(tile.x, tile.y);
      const legal = apsp.legalByIdx[curIdx];
      const danger = activeDangerousGhosts(state, apsp);
      const curMinG = danger.reduce((m, g) => Math.min(m, ghostDistFrom(apsp, curIdx, g)), 999);

      // Pick target from tour
      let targetIdx = tourPtr < tour.length ? tour[tourPtr] : curIdx;
      // Optional nearest-override if very close to an uneaten pellet
      if (params.nearestOverrideDist > 0) {
        let nearD = 999;
        let nearU = -1;
        for (const k of state.pellets) {
          const u = apsp.idxOfKey(k);
          const dd = apsp.d(curIdx, u);
          if (dd >= 0 && dd < nearD) {
            nearD = dd;
            nearU = u;
          }
        }
        if (nearU !== -1 && nearD <= params.nearestOverrideDist && apsp.d(curIdx, targetIdx) > nearD + params.overrideMargin) {
          targetIdx = nearU;
        }
      }

      // If in danger, seek nearby power pellet if close
      if (curMinG <= params.powerPanicDist && state.powerPellets.size > 0) {
        let bestPow = -1;
        let bestPowD = 999;
        for (const k of state.powerPellets) {
          const u = apsp.idxOfKey(k);
          const dd = apsp.d(curIdx, u);
          if (dd >= 0 && dd < bestPowD) {
            bestPowD = dd;
            bestPow = u;
          }
        }
        if (bestPow !== -1 && bestPowD <= params.powerSeekMax) {
          targetIdx = bestPow;
        }
      }

      const scored = legal.map((dir) => {
        const next = stepTile(tile, dir);
        const ni = apsp.idx(next.x, next.y);
        const nextKey = `${next.x},${next.y}`;
        let minG = 999;
        let minNextG = 999;
        for (const g of danger) {
          const gd = ghostDistFrom(apsp, ni, g);
          if (gd < minG) minG = gd;
          const ngd = apsp.d(ni, g.nextIdx);
          if (ngd >= 0 && ngd < minNextG) minNextG = ngd;
        }
        const dt = apsp.d(ni, targetIdx);
        let sc = -dt * 12;
        if (state.pellets.has(nextKey)) sc += params.wStepPellet;
        if (state.powerPellets.has(nextKey)) {
          if (curMinG <= params.powerPanicDist || state.pellets.size === 0) sc += 120;
          else sc += params.wPowerNeutral;
        }
        if (dir === oppDir(state.pacman.direction)) sc -= params.revPenalty;
        if (minG <= 1) sc -= 12000;
        else if (minG <= 2) sc -= params.wDanger2;
        else if (minG <= params.dangerRadius) sc -= params.wDangerNear * (params.dangerRadius + 1 - minG);
        if (params.wPredDanger > 0 && minNextG <= 1) sc -= params.wPredDanger;
        return { dir, sc };
      });
      scored.sort((a, b) => b.sc - a.sc);

      let chosen = scored[0].dir;
      if (params.safetyHorizon > 0 && curMinG <= params.safetyCheckDist) {
        let found = false;
        for (const cand of scored) {
          if (isMoveSafe(engineCtx, state, cand.dir, apsp, params.safetyHorizon)) {
            chosen = cand.dir;
            found = true;
            break;
          }
        }
        if (!found) {
          for (const cand of scored) {
            if (isMoveSafe(engineCtx, state, cand.dir, apsp, 14)) {
              chosen = cand.dir;
              break;
            }
          }
        }
      }
      engine.requestDirection(state, chosen);
      code = DIR_TO_CODE[chosen];
      lastDecisionKey = key;
    }
    actions.push(code);

    const events = engine.stepGame(state, types.FIXED_DT_MS);
    for (const ev of events) {
      if (ev.type === "POWER_PELLET_EATEN") powerPelletsEaten += 1;
      else if (ev.type === "PACMAN_DIED") {
        deaths += 1;
        return { actions, won: false, ticks: state.tick, score: state.score, deaths, pelletsEaten: state.pelletsEaten, powerPelletsEaten, ghostsEaten: state.ghostsEaten };
      } else if (ev.type === "LEVEL_CLEARED") {
        won = true;
      }
    }
    if (won || state.status === "GAME_OVER") break;
  }

  return {
    actions,
    won,
    ticks: state.tick,
    score: state.score,
    deaths,
    pelletsEaten: state.pelletsEaten,
    powerPelletsEaten,
    ghostsEaten: state.ghostsEaten,
  };
}

// ---------- Enhanced Cluster-Safe BFS v2 ----------
function scoreCandidateV2(state, apsp, dir, params, pellets, power, danger, curMinG) {
  const tile = state.pacman.tile;
  const next = stepTile(tile, dir);
  const ni = apsp.idx(next.x, next.y);
  const nextKey = `${next.x},${next.y}`;
  const isPellet = state.pellets.has(nextKey);
  const isPower = state.powerPellets.has(nextKey);
  const isRev = dir === oppDir(state.pacman.direction);

  let minG = 999;
  let minNextG = 999;
  let closeDangerCount = 0;
  for (let i = 0; i < danger.length; i += 1) {
    const g = danger[i];
    const gd = ghostDistFrom(apsp, ni, g);
    if (gd < minG) minG = gd;
    if (gd <= params.dangerRadius) closeDangerCount += 1;
    const ngd = apsp.d(ni, g.nextIdx);
    if (ngd >= 0 && ngd < minNextG) minNextG = ngd;
  }

  let minP = 999;
  let secondP = 999;
  let nearP = 0;
  let sumNearInv = 0;
  let farP = -1;
  for (let i = 0; i < pellets.length; i += 1) {
    const pd = apsp.d(ni, pellets[i]);
    if (pd >= 0) {
      if (pd < minP) { secondP = minP; minP = pd; }
      else if (pd < secondP) { secondP = pd; }
      if (pd > farP) farP = pd;
      if (pd <= params.localRadius) {
        nearP += 1;
        sumNearInv += 1 / (pd + 1);
      }
    }
  }

  let minPow = 999;
  for (let i = 0; i < power.length; i += 1) {
    const pd = apsp.d(ni, power[i]);
    if (pd >= 0 && pd < minPow) minPow = pd;
  }

  let targetDist = minP;
  if (minPow < targetDist) {
    if (pellets.length === 0 || curMinG <= params.powerTriggerDist || params.powerPenalty <= 0) {
      targetDist = minPow;
    } else if (minPow === 0 && minP > 1) {
      targetDist = 0;
    }
  }

  let score = -targetDist * params.wDist;
  if (params.wSecondP > 0 && secondP < 999) score -= secondP * params.wSecondP;
  if (params.wFarP > 0 && farP > 0) score -= farP * params.wFarP;

  if (isPellet) score += params.wStepPellet;
  if (isPower) {
    if (pellets.length === 0) {
      score += params.wStepPellet * 2;
    } else if (curMinG <= params.powerTriggerDist) {
      score += params.wPowerDangerBonus;
    } else {
      score -= params.powerPenalty;
    }
  }

  score += nearP * params.wLocalCount + sumNearInv * params.wLocalInv;
  if (isRev) score -= params.revPenalty;

  if (minG <= 1) score -= params.wDanger1;
  else if (minG <= 2) score -= params.wDanger2;
  else if (minG <= params.dangerRadius) score -= params.wDangerNear * (params.dangerRadius + 1 - minG);
  if (params.wPredDanger > 0 && minNextG <= 1) score -= params.wPredDanger;
  score -= closeDangerCount * params.wCloseCount;

  if (params.wEdgeBonus > 0 && isPellet && apsp.deg[ni] <= 2) score += params.wEdgeBonus;
  if (params.wCornerBias > 0 && power.length > 0) {
    const cx = apsp.width * 0.5;
    const cy = apsp.height * 0.5;
    score += (Math.abs(next.x - cx) + Math.abs(next.y - cy)) * params.wCornerBias;
  }
  if (curMinG <= params.powerTriggerDist && minPow < 999) {
    score += (15 - minPow) * params.wPowerSeek;
  }
  if (params.wFrightChase > 0 && state.fright.remainingMs > 1200) {
    const fright = activeFrightenedGhosts(state, apsp);
    if (fright.length > 0) {
      let minF = 999;
      for (const fg of fright) {
        const fd = apsp.d(ni, fg.idx);
        if (fd >= 0 && fd < minF) minF = fd;
      }
      if (minF <= params.frightChaseDist) score += params.wFrightChase / (minF + 1);
    }
  }
  return score;
}

function runClusterV2(engineCtx, seed, params, maxTicks = 5000) {
  const { engine, types } = engineCtx;
  const state = engine.createGame({ seed });
  engine.startGame(state);
  const apsp = buildAPSP(state.maze);

  const actions = [];
  let won = false;
  let deaths = 0;
  let powerPelletsEaten = 0;
  let lastDecisionKey = "";

  for (let t = 0; t < maxTicks; t += 1) {
    const cx = state.pacman.tile.x + 0.5;
    const cy = state.pacman.tile.y + 0.5;
    const distC = Math.abs(state.pacman.position.x - cx) + Math.abs(state.pacman.position.y - cy);
    const key = `${state.pacman.tile.x},${state.pacman.tile.y},${state.epoch}`;

    let code = ".";
    if ((distC < 0.12 && key !== lastDecisionKey) || t === 0) {
      const tile = state.pacman.tile;
      const curIdx = apsp.idx(tile.x, tile.y);
      const legal = apsp.legalByIdx[curIdx];
      let chosen = legal[0] ?? null;

      if (legal.length > 1) {
        const pellets = [];
        for (const k of state.pellets) pellets.push(apsp.idxOfKey(k));
        const power = [];
        for (const k of state.powerPellets) power.push(apsp.idxOfKey(k));
        const danger = activeDangerousGhosts(state, apsp);
        let curMinG = 999;
        for (let i = 0; i < danger.length; i += 1) {
          const gd = ghostDistFrom(apsp, curIdx, danger[i]);
          if (gd < curMinG) curMinG = gd;
        }
        const scored = legal.map((dir) => ({
          dir,
          sc: scoreCandidateV2(state, apsp, dir, params, pellets, power, danger, curMinG),
        }));
        scored.sort((a, b) => b.sc - a.sc);
        chosen = scored[0].dir;

        if (params.safetyHorizon > 0 && curMinG <= params.safetyCheckDist) {
          let safeFound = false;
          for (const cand of scored) {
            if (isMoveSafe(engineCtx, state, cand.dir, apsp, params.safetyHorizon)) {
              chosen = cand.dir;
              safeFound = true;
              break;
            }
          }
          if (!safeFound) {
            for (const cand of scored) {
              if (isMoveSafe(engineCtx, state, cand.dir, apsp, 14)) {
                chosen = cand.dir;
                break;
              }
            }
          }
        }
      }

      if (chosen !== null) {
        engine.requestDirection(state, chosen);
        code = DIR_TO_CODE[chosen];
      }
      lastDecisionKey = key;
    }
    actions.push(code);

    const events = engine.stepGame(state, types.FIXED_DT_MS);
    for (const ev of events) {
      if (ev.type === "POWER_PELLET_EATEN") powerPelletsEaten += 1;
      else if (ev.type === "PACMAN_DIED") {
        deaths += 1;
        return { actions, won: false, ticks: state.tick, score: state.score, deaths, pelletsEaten: state.pelletsEaten, powerPelletsEaten, ghostsEaten: state.ghostsEaten };
      } else if (ev.type === "LEVEL_CLEARED") {
        won = true;
      }
    }
    if (won || state.status === "GAME_OVER") break;
  }

  return {
    actions,
    won,
    ticks: state.tick,
    score: state.score,
    deaths,
    pelletsEaten: state.pelletsEaten,
    powerPelletsEaten,
    ghostsEaten: state.ghostsEaten,
  };
}

// ---------- Exact Post-Run Mid-Tile Reversal Compressor ----------
function polishMidTileReversals(engineCtx, seed, actions) {
  const { engine, types } = engineCtx;
  let curActions = actions.slice();
  let curVer = replayActions(engineCtx, seed, curActions);
  if (!curVer.won || curVer.deaths > 0) return { actions: curActions, ver: curVer, reversalsShaved: 0 };

  let shaved = 0;
  // Detect reversals by tracing exact engine state tick-by-tick
  for (let pass = 0; pass < 3; pass += 1) {
    let improvedThisPass = false;
    const state = engine.createGame({ seed });
    engine.startGame(state);
    const revEvents = [];

    for (let t = 0; t < curActions.length; t += 1) {
      const code = curActions[t];
      const prevDir = state.pacman.direction;
      const reqDir = code === "U" ? "UP" : code === "L" ? "LEFT" : code === "D" ? "DOWN" : code === "R" ? "RIGHT" : null;
      if (reqDir) engine.requestDirection(state, reqDir);
      const beforeTile = { x: state.pacman.tile.x, y: state.pacman.tile.y };
      const events = engine.stepGame(state, types.FIXED_DT_MS);
      const afterDir = state.pacman.direction;
      if (afterDir === oppDir(prevDir) && t >= 10) {
        revEvents.push({ tick: t, revCode: DIR_TO_CODE[afterDir], revDir: afterDir });
      }
      if (events.some((e) => e.type === "LEVEL_CLEARED")) break;
    }

    // Try shifting each reversal earlier by 1..9 ticks
    for (const rv of revEvents) {
      const tOrig = rv.tick;
      for (let shift = 9; shift >= 1; shift -= 1) {
        const tNew = tOrig - shift;
        if (tNew < 0) continue;
        const cand = curActions.slice();
        cand[tNew] = rv.revCode;
        cand[tOrig] = ".";
        const v = replayActions(engineCtx, seed, cand);
        if (v.won && v.deaths === 0 && v.pelletsEaten === 240 && v.powerPelletsEaten === 4) {
          if (v.ticks < curVer.ticks || (v.ticks === curVer.ticks && v.score > curVer.score)) {
            curActions = cand.slice(0, v.ticks);
            curVer = v;
            shaved += 1;
            improvedThisPass = true;
            break;
          }
        }
      }
    }
    if (!improvedThisPass) break;
  }

  return { actions: curActions, ver: curVer, reversalsShaved: shaved };
}

function sampleClusterConfig(rng, idx) {
  return {
    name: `v2_rand_${idx}`,
    wDist: 6 + rng() * 20,
    wStepPellet: 4 + rng() * 30,
    wLocalCount: rng() * 3.0,
    wLocalInv: rng() * 5.0,
    localRadius: 2 + Math.floor(rng() * 6),
    revPenalty: rng() * 36,
    dangerRadius: 2 + Math.floor(rng() * 4),
    wDanger1: 7000 + rng() * 6000,
    wDanger2: 800 + rng() * 3200,
    wDangerNear: rng() * 240,
    wPredDanger: rng() > 0.4 ? rng() * 3000 : 0,
    wCloseCount: rng() * 140,
    powerPenalty: rng() > 0.3 ? rng() * 35 : 0,
    powerTriggerDist: 2 + Math.floor(rng() * 6),
    wPowerDangerBonus: 100 + rng() * 350,
    wPowerSeek: rng() * 60,
    wFrightChase: rng() > 0.8 ? rng() * 15 : 0,
    frightChaseDist: 2 + Math.floor(rng() * 3),
    wEdgeBonus: rng() * 8,
    wCornerBias: rng() * 0.3,
    wSecondP: rng() > 0.5 ? rng() * 3 : 0,
    wFarP: rng() > 0.65 ? rng() * 0.8 : 0,
    safetyHorizon: 24 + Math.floor(rng() * 20),
    safetyCheckDist: 5 + Math.floor(rng() * 3),
  };
}

function sampleTourConfig(rng, idx) {
  return {
    name: `tour_p_${idx}`,
    nearestOverrideDist: Math.floor(rng() * 4),
    overrideMargin: 1 + Math.floor(rng() * 3),
    powerPanicDist: 3 + Math.floor(rng() * 4),
    powerSeekMax: 4 + Math.floor(rng() * 8),
    wStepPellet: 2 + rng() * 14,
    wPowerNeutral: (rng() - 0.5) * 20,
    revPenalty: rng() * 20,
    dangerRadius: 2 + Math.floor(rng() * 3),
    wDanger2: 1000 + rng() * 3000,
    wDangerNear: rng() * 200,
    wPredDanger: rng() > 0.4 ? rng() * 3000 : 0,
    safetyHorizon: 26 + Math.floor(rng() * 18),
    safetyCheckDist: 5 + Math.floor(rng() * 3),
  };
}

// ---------- Worker Thread ----------
if (!isMainThread) {
  const { seed, workerIdx, numCluster, numTour, engineDir, maxTicksCap, tours } = workerData;
  const engineCtx = loadEngine(engineDir);
  const rng = mulberry32(20261225 + seed * 10007 + workerIdx * 7919);

  let best = null;
  let evals = 0;

  const tryResult = (res, method, cfgName, cfgObj) => {
    evals += 1;
    if (!res.won || res.deaths > 0) return;
    if (res.pelletsEaten !== 240 || res.powerPelletsEaten !== 4) return;
    if (!best || res.ticks < best.ticks || (res.ticks === best.ticks && res.score > best.score)) {
      best = {
        ticks: res.ticks,
        score: res.score,
        deaths: res.deaths,
        pelletsEaten: res.pelletsEaten,
        powerPelletsEaten: res.powerPelletsEaten,
        ghostsEaten: res.ghostsEaten,
        actions: res.actions,
        method,
        cfgName,
        cfgObj,
      };
    }
  };

  // Phase 1: Tour-guided runs
  for (let ti = 0; ti < tours.length; ti += 1) {
    const tour = tours[ti].tour;
    for (let i = 0; i < numTour; i += 1) {
      const cfg = sampleTourConfig(rng, `t${ti}_${i}`);
      const res = runTourGuided(engineCtx, seed, tour, cfg, maxTicksCap);
      tryResult(res, `tour_guided_t${ti}_L${tours[ti].len}`, cfg.name, cfg);
    }
  }

  // Phase 2: Cluster-safe BFS v2 runs
  for (let i = 0; i < numCluster; i += 1) {
    const cfg = sampleClusterConfig(rng, `w${workerIdx}_${i}`);
    const res = runClusterV2(engineCtx, seed, cfg, maxTicksCap);
    tryResult(res, "cluster_safe_bfs_v2", cfg.name, cfg);
  }

  // Phase 3: Local mutation around worker best (if cluster)
  if (best && best.method === "cluster_safe_bfs_v2") {
    for (let m = 0; m < 120; m += 1) {
      const base = best.cfgObj;
      const mut = { ...base, name: `${base.name}_mut${m}` };
      for (const k of ["wDist", "wStepPellet", "wLocalCount", "wLocalInv", "revPenalty", "wDangerNear", "wCloseCount", "powerPenalty", "wEdgeBonus", "wCornerBias", "wSecondP", "wFarP", "wPowerSeek"]) {
        if (rng() < 0.35) {
          mut[k] = Math.max(0, base[k] * (0.8 + rng() * 0.4) + (rng() - 0.5) * 0.5);
        }
      }
      const res = runClusterV2(engineCtx, seed, mut, Math.min(maxTicksCap, best.ticks + 120));
      tryResult(res, "cluster_safe_bfs_v2_evo", mut.name, mut);
    }
  }

  parentPort.postMessage({ workerIdx, evals, best });
  process.exit(0);
}

// ---------- Main Thread ----------
async function runSeedParallel(seed, opts) {
  const { engineDir, workers, numClusterPerWorker, numTourPerWorker, maxTicksCap, tours, v1Ticks } = opts;
  console.log(`\n=== Seed ${seed} (v1=${v1Ticks}f, workers=${workers}, tours=${tours.length}) ===`);

  const promises = [];
  for (let w = 0; w < workers; w += 1) {
    promises.push(
      new Promise((resolve, reject) => {
        const worker = new Worker(__filename, {
          workerData: {
            seed,
            workerIdx: w,
            numCluster: numClusterPerWorker,
            numTour: numTourPerWorker,
            engineDir,
            maxTicksCap,
            tours,
          },
        });
        worker.on("message", resolve);
        worker.on("error", reject);
        worker.on("exit", (code) => {
          if (code !== 0) reject(new Error(`Worker ${w} exited ${code}`));
        });
      }),
    );
  }

  const results = await Promise.all(promises);
  let totalEvals = 0;
  let globalBest = null;
  for (const r of results) {
    totalEvals += r.evals;
    if (r.best) {
      if (!globalBest || r.best.ticks < globalBest.ticks || (r.best.ticks === globalBest.ticks && r.best.score > globalBest.score)) {
        globalBest = r.best;
      }
    }
  }

  if (!globalBest) {
    throw new Error(`No 0-death 240/240 clear found for seed ${seed} in ${totalEvals} evals`);
  }
  console.log(`  Raw best s${seed}: ${globalBest.method}:${globalBest.cfgName} -> ${globalBest.ticks}f, score=${globalBest.score}, evals=${totalEvals}`);

  // Polish with exact mid-tile reversals!
  const engineCtx = loadEngine(engineDir);
  const polished = polishMidTileReversals(engineCtx, seed, globalBest.actions);
  console.log(`  Polished s${seed}: ${polished.ver.ticks}f (shaved ${globalBest.ticks - polished.ver.ticks}f via ${polished.reversalsShaved} mid-tile reversals), score=${polished.ver.score}`);

  const verified = verifyDoubleRun(engineCtx, seed, polished.actions);
  return {
    verified,
    method: polished.reversalsShaved > 0 ? `${globalBest.method}+midtile_rev` : globalBest.method,
    cfgName: globalBest.cfgName,
    totalEvals,
    rawTicks: globalBest.ticks,
    reversalsShaved: polished.reversalsShaved,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const getArg = (flag, def = null) => {
    const i = args.indexOf(flag);
    return i >= 0 && i + 1 < args.length ? args[i + 1] : def;
  };
  const seeds = getArg("--seeds", "42,99").split(",").map(Number);
  const workers = Number(getArg("--workers", "16"));
  const numClusterPerWorker = Number(getArg("--cluster-per-worker", "350"));
  const numTourPerWorker = Number(getArg("--tour-per-worker", "30"));
  const numTours = Number(getArg("--tours", "8"));
  const outDir = getArg("--out-dir", "/tmp/open-tas-jev-pacman-adapter/runs_v2");
  const engineDir = getArg("--engine-dir", process.env.JEV_PACMAN_ENGINE_DIR || "/tmp/open-tas-jev-pacman-build");
  fs.mkdirSync(outDir, { recursive: true });

  const v1Ref = {
    42: { ticks: 3496, score: 3400, deaths: 0, ghosts: 3, baseline_ticks: 3539, baseline_score: 4000, baseline_deaths: 2 },
    99: { ticks: 3363, score: 2600, deaths: 0, ghosts: 0, baseline_ticks: 4135, baseline_score: 2800, baseline_deaths: 1 },
  };

  console.log(`Building ${numTours} elite static TSP tours...`);
  const engineCtx = loadEngine(engineDir);
  const maze = engineCtx.engine.defaultMaze();
  const apsp = buildAPSP(maze);
  const tours = [];
  for (let i = 0; i < numTours; i += 1) {
    const t = buildStaticTour(maze, apsp, 4242 + i * 1337, 250000);
    tours.push(t);
  }
  tours.sort((a, b) => a.len - b.len);
  console.log(`Tour lengths: ${tours.map((t) => t.len).join(", ")} tiles`);

  const summary = {
    game_id: "ext_js_jev_pacman",
    upstream_repo: "tetsuya-dev-jp/jev-pacman",
    commit_sha: "e364d2ee",
    version: "v2",
    seeds: {},
  };

  for (const seed of seeds) {
    const v1 = v1Ref[seed] || { ticks: 0, score: 0, deaths: 0, ghosts: 0, baseline_ticks: 0, baseline_score: 0, baseline_deaths: 0 };
    const r = await runSeedParallel(seed, {
      engineDir,
      workers,
      numClusterPerWorker,
      numTourPerWorker,
      maxTicksCap: 4500,
      tours: tours.slice(0, Math.min(6, tours.length)),
      v1Ticks: v1.ticks,
    });

    const v = r.verified;
    const savedVsV1 = v1.ticks - v.ticks;
    const pctVsV1 = Number(((savedVsV1 / v1.ticks) * 100).toFixed(2));
    const savedVsBase = v1.baseline_ticks - v.ticks;
    const pctVsBase = Number(((savedVsBase / v1.baseline_ticks) * 100).toFixed(2));

    const rec = buildSubmissionRecord({
      seed,
      agentId: "ext_js_jev_pacman_tas_v2",
      verified: v,
      notes: `v2 TAS polish (${r.method}, ${r.cfgName}): ${v1.ticks}f -> ${v.ticks}f (${savedVsV1}f faster vs v1, ${pctVsV1}%), ${v.deaths} deaths, score ${v.score} (delta ${v.score - v1.score} vs v1).`,
      extra: {
        version: "v2",
        optimizer: r.method,
        best_config: r.cfgName,
        optimizer_evals: r.totalEvals,
        raw_best_ticks: r.rawTicks,
        midtile_reversals_shaved: r.reversalsShaved,
        v1_frames: v1.ticks,
        v1_score: v1.score,
        frames_saved_vs_v1: savedVsV1,
        speedup_pct_vs_v1: pctVsV1,
        score_delta_vs_v1: v.score - v1.score,
        baseline_frames: v1.baseline_ticks,
        baseline_score: v1.baseline_score,
        baseline_deaths: v1.baseline_deaths,
        frames_saved: savedVsBase,
        speedup_pct: pctVsBase,
      },
    });

    const outPath = path.join(outDir, `ext_js_jev_pacman_tas_v2_s${seed}.json`);
    fs.writeFileSync(outPath, JSON.stringify(rec));
    console.log(
      `V2 VERIFIED s${seed}: ticks=${v.ticks} (vs v1: ${v1.ticks}, delta=${-savedVsV1}f / -${pctVsV1}%) score=${v.score} (vs v1: ${v1.score}, delta=${v.score - v1.score}) deaths=${v.deaths} pellets=${v.pelletsEaten}/240 power=${v.powerPelletsEaten}/4 ghosts=${v.ghostsEaten}`,
    );
    console.log(`  det_hash: ${v.determinismHash}`);
    console.log(`  act_hash: ${v.actionsSha256}`);

    summary.seeds[String(seed)] = {
      v1: { ticks: v1.ticks, score: v1.score, deaths: v1.deaths, ghosts_eaten: v1.ghosts },
      v2: {
        won: v.won,
        ticks: v.ticks,
        score: v.score,
        deaths: v.deaths,
        pellets_eaten: v.pelletsEaten,
        power_pellets_eaten: v.powerPelletsEaten,
        ghosts_eaten: v.ghostsEaten,
        optimizer: r.method,
        best_config: r.cfgName,
        optimizer_evals: r.totalEvals,
        raw_best_ticks: r.rawTicks,
        midtile_reversals_shaved: r.reversalsShaved,
        determinism_hash: v.determinismHash,
        actions_sha256: v.actionsSha256,
        verified_double_run: v.verifiedDoubleRun,
      },
      delta_vs_v1: {
        frames_saved: savedVsV1,
        speedup_pct: pctVsV1,
        score_delta: v.score - v1.score,
        deaths_delta: v.deaths - v1.deaths,
      },
      delta_vs_baseline: {
        frames_saved: savedVsBase,
        speedup_pct: pctVsBase,
        score_delta: v.score - v1.baseline_score,
        deaths_delta: v.deaths - v1.baseline_deaths,
      },
    };
  }

  fs.writeFileSync(path.join(outDir, "summary_v2.json"), JSON.stringify(summary, null, 2));
  console.log("\n=== V2 COMPLETE ===");
}

if (isMainThread) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
