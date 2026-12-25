import fs from "node:fs";
import path from "node:path";
import {
  DIR_TO_CODE,
  DIRS,
  DEFAULT_MAX_TICKS,
  buildSubmissionRecord,
  cloneState,
  loadEngine,
  verifyDoubleRun,
} from "./adapter.mjs";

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
    d: (a, b) => dist[a * total + b],
    idx: (x, y) => y * width + x,
    idxOfKey,
  };
}

function getLegalDirs(maze, tile) {
  const out = [];
  for (const dir of DIRS) {
    const dx = dir === "LEFT" ? -1 : dir === "RIGHT" ? 1 : 0;
    const dy = dir === "UP" ? -1 : dir === "DOWN" ? 1 : 0;
    if (maze.isPacmanWalkable(tile.x + dx, tile.y + dy)) out.push(dir);
  }
  return out;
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

function activeDangerousGhosts(state, apsp) {
  const list = [];
  for (const g of state.ghosts) {
    if (g.mode === "CHASE" || g.mode === "SCATTER") {
      const gx = Math.floor(g.position.x);
      const gy = Math.floor(g.position.y);
      list.push({ ghost: g, idx: apsp.idx(gx, gy), x: gx, y: gy });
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

function chooseBaselineDir(state, apsp) {
  const tile = state.pacman.tile;
  const legal = getLegalDirs(state.maze, tile);
  if (legal.length === 0) return null;
  if (legal.length === 1) return legal[0];

  const danger = activeDangerousGhosts(state, apsp);
  const pelletIdxs = [];
  for (const k of state.pellets) pelletIdxs.push(apsp.idxOfKey(k));
  for (const k of state.powerPellets) pelletIdxs.push(apsp.idxOfKey(k));

  let bestDir = legal[0];
  let bestScore = -1e18;

  for (const dir of legal) {
    const next = stepTile(tile, dir);
    const ni = apsp.idx(next.x, next.y);
    let minG = 999;
    for (const g of danger) {
      const gd = ghostDistFrom(apsp, ni, g);
      if (gd < minG) minG = gd;
    }

    let minP = 999;
    for (const pi of pelletIdxs) {
      const pd = apsp.d(ni, pi);
      if (pd >= 0 && pd < minP) minP = pd;
    }

    let score = -minP;
    if (minG <= 2) {
      score = -10000 + minG * 100 - minP * 0.1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestDir = dir;
    }
  }
  return bestDir;
}

function remainingPelletIndices(state, apsp) {
  const pellets = [];
  for (const k of state.pellets) pellets.push(apsp.idxOfKey(k));
  const power = [];
  for (const k of state.powerPellets) power.push(apsp.idxOfKey(k));
  return { pellets, power };
}

function scoreCandidateDir(state, apsp, dir, params, cachedRem) {
  const tile = state.pacman.tile;
  const next = stepTile(tile, dir);
  const ni = apsp.idx(next.x, next.y);
  const nextKey = `${next.x},${next.y}`;
  const isPellet = state.pellets.has(nextKey);
  const isPower = state.powerPellets.has(nextKey);
  const isRev = dir === oppDir(state.pacman.direction);

  const danger = activeDangerousGhosts(state, apsp);
  const fright = activeFrightenedGhosts(state, apsp);

  let minG = 999;
  let closeDangerCount = 0;
  for (const g of danger) {
    const gd = ghostDistFrom(apsp, ni, g);
    if (gd < minG) minG = gd;
    if (gd <= params.dangerRadius) closeDangerCount += 1;
  }

  const curIdx = apsp.idx(tile.x, tile.y);
  let curMinG = 999;
  for (const g of danger) {
    const gd = ghostDistFrom(apsp, curIdx, g);
    if (gd < curMinG) curMinG = gd;
  }

  const { pellets, power } = cachedRem;
  let minP = 999;
  let nearP = 0;
  let sumNearInv = 0;
  const hasPowerNearby = power.length > 0;
  for (let i = 0; i < pellets.length; i += 1) {
    const pd = apsp.d(ni, pellets[i]);
    if (pd >= 0) {
      if (pd < minP) minP = pd;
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

  if (minG <= 1) {
    score -= params.wDanger1;
  } else if (minG <= 2) {
    score -= params.wDanger2;
  } else if (minG <= params.dangerRadius) {
    score -= params.wDangerNear * (params.dangerRadius + 1 - minG);
  }
  score -= closeDangerCount * params.wCloseCount;

  if (params.wFrightChase > 0 && fright.length > 0 && state.fright.remainingMs > 1200) {
    let minF = 999;
    for (const fg of fright) {
      const fd = apsp.d(ni, fg.idx);
      if (fd >= 0 && fd < minF) minF = fd;
    }
    if (minF <= params.frightChaseDist) {
      score += params.wFrightChase / (minF + 1);
    }
  }

  if (params.wEdgeBonus > 0 && isPellet && apsp.deg[ni] <= 2) {
    score += params.wEdgeBonus;
  }

  if (params.wCornerBias > 0 && hasPowerNearby) {
    const cx = apsp.width * 0.5;
    const cy = apsp.height * 0.5;
    score += (Math.abs(next.x - cx) + Math.abs(next.y - cy)) * params.wCornerBias;
  }

  if (curMinG <= params.powerTriggerDist && minPow < 999) {
    score += (15 - minPow) * params.wPowerSeek;
  }

  return score;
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
    const legal = getLegalDirs(sim.maze, sim.pacman.tile);
    if (legal.length >= 2 && Math.abs(sim.pacman.position.x - (tx + 0.5)) + Math.abs(sim.pacman.position.y - (ty + 0.5)) < 0.08) {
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

function chooseTasDir(engineCtx, state, apsp, params) {
  const tile = state.pacman.tile;
  const legal = getLegalDirs(state.maze, tile);
  if (legal.length === 0) return null;
  if (legal.length === 1) return legal[0];

  const cachedRem = remainingPelletIndices(state, apsp);
  const scored = legal.map((dir) => ({
    dir,
    score: scoreCandidateDir(state, apsp, dir, params, cachedRem),
  }));
  scored.sort((a, b) => b.score - a.score);

  if (params.safetyHorizon <= 0) return scored[0].dir;

  const curIdx = apsp.idx(tile.x, tile.y);
  let nearestG = 999;
  for (const g of state.ghosts) {
    if (g.mode === "CHASE" || g.mode === "SCATTER") {
      const gx = Math.floor(g.position.x);
      const gy = Math.floor(g.position.y);
      const d = apsp.d(curIdx, apsp.idx(gx, gy));
      const gd = d >= 0 ? d : Math.abs(tile.x - gx) + Math.abs(tile.y - gy);
      if (gd < nearestG) nearestG = gd;
    }
  }

  if (nearestG > params.safetyCheckDist) return scored[0].dir;

  for (const cand of scored) {
    if (isMoveSafe(engineCtx, state, cand.dir, apsp, params.safetyHorizon)) {
      return cand.dir;
    }
  }
  for (const cand of scored) {
    if (isMoveSafe(engineCtx, state, cand.dir, apsp, 14)) {
      return cand.dir;
    }
  }
  return scored[0].dir;
}

export function runPolicy(engineCtx, seed, policyFn, maxTicks = DEFAULT_MAX_TICKS) {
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
      const dir = policyFn(engineCtx, state, apsp);
      if (dir !== null) {
        engine.requestDirection(state, dir);
        code = DIR_TO_CODE[dir];
      }
      lastDecisionKey = key;
    }
    actions.push(code);

    const events = engine.stepGame(state, types.FIXED_DT_MS);
    for (const ev of events) {
      if (ev.type === "POWER_PELLET_EATEN") powerPelletsEaten += 1;
      else if (ev.type === "PACMAN_DIED") {
        deaths += 1;
        lastDecisionKey = "";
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

function evalRolloutState(state, apsp) {
  const rem = state.pellets.size + state.powerPellets.size;
  if (rem === 0) return 1e9 - state.tick;
  let minD = 999;
  const pi = apsp.idx(state.pacman.tile.x, state.pacman.tile.y);
  for (const k of state.pellets) {
    const d = apsp.d(pi, apsp.idxOfKey(k));
    if (d >= 0 && d < minD) minD = d;
  }
  for (const k of state.powerPellets) {
    const d = apsp.d(pi, apsp.idxOfKey(k));
    if (d >= 0 && d < minD) minD = d;
  }
  return -rem * 12 - minD - (state.lives < 3 ? 100000 : 0);
}

function chooseBeamTasDir(engineCtx, state, apsp, params, beamDepthTicks = 60) {
  const { engine, types } = engineCtx;
  const tile = state.pacman.tile;
  const legal = getLegalDirs(state.maze, tile);
  if (legal.length <= 1) return legal[0] ?? null;

  const cachedRem = remainingPelletIndices(state, apsp);
  const scored = legal.map((dir) => ({
    dir,
    base: scoreCandidateDir(state, apsp, dir, params, cachedRem),
  }));
  scored.sort((a, b) => b.base - a.base);

  const startLives = state.lives;
  let bestDir = scored[0].dir;
  let bestVal = -1e18;

  for (const cand of scored) {
    const sim = cloneState(state);
    engine.requestDirection(sim, cand.dir);
    let died = false;
    let cleared = false;
    let lastKey = `${sim.pacman.tile.x},${sim.pacman.tile.y},${sim.epoch}`;

    for (let t = 0; t < beamDepthTicks; t += 1) {
      if (t > 0) {
        const cx = sim.pacman.tile.x + 0.5;
        const cy = sim.pacman.tile.y + 0.5;
        const distC = Math.abs(sim.pacman.position.x - cx) + Math.abs(sim.pacman.position.y - cy);
        const k = `${sim.pacman.tile.x},${sim.pacman.tile.y},${sim.epoch}`;
        if (distC < 0.12 && k !== lastKey) {
          const dNext = chooseTasDir(engineCtx, sim, apsp, { ...params, safetyHorizon: 0 });
          if (dNext) engine.requestDirection(sim, dNext);
          lastKey = k;
        }
      }
      const events = engine.stepGame(sim, types.FIXED_DT_MS);
      if (sim.lives < startLives) {
        died = true;
        break;
      }
      for (const ev of events) {
        if (ev.type === "LEVEL_CLEARED") cleared = true;
      }
      if (cleared) break;
    }

    if (died) continue;
    const val = cleared
      ? 1e9 - sim.tick
      : evalRolloutState(sim, apsp) + cand.base * 0.05;
    if (val > bestVal) {
      bestVal = val;
      bestDir = cand.dir;
    }
  }

  return bestDir;
}

const DEFAULT_TAS_CONFIGS = [
  {
    name: "sweep_fast_a",
    wDist: 10, wStepPellet: 14, wLocalCount: 0.6, wLocalInv: 1.5, localRadius: 4,
    revPenalty: 18, dangerRadius: 4, wDanger1: 9000, wDanger2: 2400, wDangerNear: 120,
    wCloseCount: 60, powerPenalty: 12, powerTriggerDist: 4, wPowerDangerBonus: 220,
    wPowerSeek: 35, wFrightChase: 0, frightChaseDist: 2, wEdgeBonus: 2.5,
    wCornerBias: 0.05, safetyHorizon: 32, safetyCheckDist: 6,
  },
  {
    name: "sweep_fast_b",
    wDist: 12, wStepPellet: 18, wLocalCount: 1.0, wLocalInv: 2.5, localRadius: 5,
    revPenalty: 22, dangerRadius: 4, wDanger1: 9500, wDanger2: 2600, wDangerNear: 140,
    wCloseCount: 80, powerPenalty: 0, powerTriggerDist: 5, wPowerDangerBonus: 250,
    wPowerSeek: 40, wFrightChase: 0, frightChaseDist: 2, wEdgeBonus: 3.0,
    wCornerBias: 0.0, safetyHorizon: 32, safetyCheckDist: 6,
  },
  {
    name: "sweep_tight_c",
    wDist: 14, wStepPellet: 20, wLocalCount: 0.3, wLocalInv: 1.0, localRadius: 3,
    revPenalty: 12, dangerRadius: 3, wDanger1: 10000, wDanger2: 2800, wDangerNear: 90,
    wCloseCount: 40, powerPenalty: 20, powerTriggerDist: 4, wPowerDangerBonus: 300,
    wPowerSeek: 45, wFrightChase: 0, frightChaseDist: 2, wEdgeBonus: 4.0,
    wCornerBias: 0.08, safetyHorizon: 36, safetyCheckDist: 6,
  },
  {
    name: "sweep_power_score_d",
    wDist: 11, wStepPellet: 16, wLocalCount: 0.8, wLocalInv: 2.0, localRadius: 4,
    revPenalty: 16, dangerRadius: 4, wDanger1: 9000, wDanger2: 2200, wDangerNear: 100,
    wCloseCount: 50, powerPenalty: 4, powerTriggerDist: 6, wPowerDangerBonus: 260,
    wPowerSeek: 35, wFrightChase: 12, frightChaseDist: 3, wEdgeBonus: 2.0,
    wCornerBias: 0.04, safetyHorizon: 32, safetyCheckDist: 6,
  },
  {
    name: "sweep_corner_e",
    wDist: 10, wStepPellet: 12, wLocalCount: 0.2, wLocalInv: 0.5, localRadius: 3,
    revPenalty: 26, dangerRadius: 3, wDanger1: 10000, wDanger2: 3000, wDangerNear: 110,
    wCloseCount: 50, powerPenalty: 0, powerTriggerDist: 4, wPowerDangerBonus: 200,
    wPowerSeek: 30, wFrightChase: 0, frightChaseDist: 2, wEdgeBonus: 5.0,
    wCornerBias: 0.12, safetyHorizon: 36, safetyCheckDist: 6,
  },
  {
    name: "sweep_greedy_plus_f",
    wDist: 16, wStepPellet: 24, wLocalCount: 0.0, wLocalInv: 0.8, localRadius: 3,
    revPenalty: 10, dangerRadius: 3, wDanger1: 10000, wDanger2: 2500, wDangerNear: 80,
    wCloseCount: 30, powerPenalty: 8, powerTriggerDist: 3, wPowerDangerBonus: 280,
    wPowerSeek: 50, wFrightChase: 0, frightChaseDist: 2, wEdgeBonus: 1.5,
    wCornerBias: 0.0, safetyHorizon: 36, safetyCheckDist: 6,
  },
];

function mulberry32(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleConfig(rng, idx) {
  return {
    name: `rand_${idx}`,
    wDist: 8 + rng() * 14,
    wStepPellet: 6 + rng() * 24,
    wLocalCount: rng() * 2.2,
    wLocalInv: rng() * 4.0,
    localRadius: 2 + Math.floor(rng() * 5),
    revPenalty: 4 + rng() * 32,
    dangerRadius: 3 + Math.floor(rng() * 3),
    wDanger1: 8000 + rng() * 4000,
    wDanger2: 1200 + rng() * 2500,
    wDangerNear: 20 + rng() * 200,
    wCloseCount: rng() * 120,
    powerPenalty: rng() > 0.35 ? rng() * 28 : 0,
    powerTriggerDist: 2 + Math.floor(rng() * 5),
    wPowerDangerBonus: 120 + rng() * 280,
    wPowerSeek: 10 + rng() * 50,
    wFrightChase: rng() > 0.7 ? rng() * 15 : 0,
    frightChaseDist: 2 + Math.floor(rng() * 3),
    wEdgeBonus: rng() * 7,
    wCornerBias: rng() * 0.25,
    safetyHorizon: 32,
    safetyCheckDist: 6,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const getArg = (flag, def = null) => {
    const i = args.indexOf(flag);
    return i >= 0 && i + 1 < args.length ? args[i + 1] : def;
  };
  const seeds = (getArg("--seeds", "42,99")).split(",").map(Number);
  const outDir = getArg("--out-dir", "/tmp/open-tas-jev-pacman-adapter/runs");
  const numRand = Number(getArg("--rand", "120"));
  const beamRun = getArg("--beam", "1") !== "0";
  const engineDir = getArg("--engine-dir", process.env.JEV_PACMAN_ENGINE_DIR || "/tmp/open-tas-jev-pacman-build");

  fs.mkdirSync(outDir, { recursive: true });
  const engineCtx = loadEngine(engineDir);
  const rng = mulberry32(20261225);
  const randConfigs = Array.from({ length: numRand }, (_, i) => sampleConfig(rng, i));
  const allConfigs = [...DEFAULT_TAS_CONFIGS, ...randConfigs];

  const summary = {
    game_id: "ext_js_jev_pacman",
    upstream_repo: "tetsuya-dev-jp/jev-pacman",
    commit_sha: "e364d2ee",
    seeds: {},
  };

  for (const seed of seeds) {
    console.log(`\n=== Seed ${seed} ===`);
    const baseRaw = runPolicy(engineCtx, seed, (_e, st, ap) => chooseBaselineDir(st, ap));
    const baseVer = verifyDoubleRun(engineCtx, seed, baseRaw.actions);
    const baseRec = buildSubmissionRecord({
      seed,
      agentId: "ext_js_jev_pacman_baseline",
      verified: baseVer,
      notes: "Greedy nearest-pellet BFS baseline with basic ghost evasion (danger radius <= 2).",
      extra: {
        policy: "greedy_nearest_pellet_bfs",
        optimizer: "baseline",
      },
    });
    const basePath = path.join(outDir, `ext_js_jev_pacman_baseline_s${seed}.json`);
    fs.writeFileSync(basePath, JSON.stringify(baseRec));
    console.log(
      `BASELINE s${seed}: won=${baseVer.won} ticks=${baseVer.ticks} score=${baseVer.score} deaths=${baseVer.deaths} pellets=${baseVer.pelletsEaten}/240 power=${baseVer.powerPelletsEaten}/4 ghosts=${baseVer.ghostsEaten}`,
    );

    let best = null;
    let bestCfg = null;
    let bestMethod = "";
    let evals = 0;

    const consider = (res, cfg, method) => {
      evals += 1;
      if (!res.won || res.deaths > 0) return;
      if (
        !best ||
        res.ticks < best.ticks ||
        (res.ticks === best.ticks && res.score > best.score)
      ) {
        best = res;
        bestCfg = cfg;
        bestMethod = method;
        console.log(
          `  [new best s${seed}] ${method}:${cfg.name} -> ticks=${res.ticks} score=${res.score} power=${res.powerPelletsEaten}/4 ghosts=${res.ghostsEaten} deaths=${res.deaths}`,
        );
      }
    };

    for (const cfg of allConfigs) {
      const res = runPolicy(engineCtx, seed, (e, st, ap) => chooseTasDir(e, st, ap, cfg));
      consider(res, cfg, "cluster_safe_bfs");
    }

    if (beamRun && bestCfg) {
      const beamDepths = [40, 60, 90, 120];
      for (const depth of beamDepths) {
        const res = runPolicy(engineCtx, seed, (e, st, ap) => chooseBeamTasDir(e, st, ap, bestCfg, depth));
        consider(res, bestCfg, `beam_rollout_${depth}t`);
      }
    }

    if (!best) {
      throw new Error(`No 0-death clear found for seed ${seed} in ${evals} evaluations`);
    }

    const tasVer = verifyDoubleRun(engineCtx, seed, best.actions);
    const saved = baseVer.won ? baseVer.ticks - tasVer.ticks : null;
    const pct = baseVer.won ? Number(((saved / baseVer.ticks) * 100).toFixed(2)) : null;

    const tasRec = buildSubmissionRecord({
      seed,
      agentId: "ext_js_jev_pacman_tas",
      verified: tasVer,
      notes: baseVer.won
        ? `TAS-optimized (${bestMethod}, ${bestCfg.name}): ${baseVer.ticks}f -> ${tasVer.ticks}f (${saved}f faster, ${pct}%), ${tasVer.deaths} deaths, score ${tasVer.score}.`
        : `TAS-optimized (${bestMethod}, ${bestCfg.name}): full clear in ${tasVer.ticks}f, ${tasVer.deaths} deaths, score ${tasVer.score} (baseline did not clear).`,
      extra: {
        optimizer: bestMethod,
        best_config: bestCfg.name,
        optimizer_evals: evals,
        baseline_frames: baseVer.ticks,
        baseline_won: baseVer.won,
        baseline_deaths: baseVer.deaths,
        baseline_score: baseVer.score,
        frames_saved: saved,
        speedup_pct: pct,
      },
    });
    const tasPath = path.join(outDir, `ext_js_jev_pacman_tas_s${seed}.json`);
    fs.writeFileSync(tasPath, JSON.stringify(tasRec));
    console.log(
      `TAS      s${seed}: won=${tasVer.won} ticks=${tasVer.ticks} score=${tasVer.score} deaths=${tasVer.deaths} pellets=${tasVer.pelletsEaten}/240 power=${tasVer.powerPelletsEaten}/4 ghosts=${tasVer.ghostsEaten} saved=${saved}f (${pct}%)`,
    );

    summary.seeds[String(seed)] = {
      baseline: {
        won: baseVer.won,
        ticks: baseVer.ticks,
        score: baseVer.score,
        deaths: baseVer.deaths,
        pellets_eaten: baseVer.pelletsEaten,
        power_pellets_eaten: baseVer.powerPelletsEaten,
        ghosts_eaten: baseVer.ghostsEaten,
        determinism_hash: baseVer.determinismHash,
        actions_sha256: baseVer.actionsSha256,
      },
      tas: {
        won: tasVer.won,
        ticks: tasVer.ticks,
        score: tasVer.score,
        deaths: tasVer.deaths,
        pellets_eaten: tasVer.pelletsEaten,
        power_pellets_eaten: tasVer.powerPelletsEaten,
        ghosts_eaten: tasVer.ghostsEaten,
        optimizer: bestMethod,
        best_config: bestCfg.name,
        optimizer_evals: evals,
        determinism_hash: tasVer.determinismHash,
        actions_sha256: tasVer.actionsSha256,
      },
      delta: {
        frames_saved: saved,
        speedup_pct: pct,
        score_delta: tasVer.score - baseVer.score,
        deaths_delta: tasVer.deaths - baseVer.deaths,
      },
    };
  }

  fs.writeFileSync(path.join(outDir, "summary.json"), JSON.stringify(summary, null, 2));
  console.log("\n=== DONE ===");
}
