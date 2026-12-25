import fs from "node:fs";
import path from "node:path";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import {
  DIR_TO_CODE,
  DIRS,
  buildSubmissionRecord,
  cloneState,
  loadEngine,
  verifyDoubleRun,
  replayActions,
} from "./adapter.mjs";

const __filename = fileURLToPath(import.meta.url);

function buildAPSP(maze) {
  const { width, height } = maze;
  const total = width * height;
  const dist = new Int16Array(total * total);
  dist.fill(-1);
  const dirs = [[0, -1], [-1, 0], [0, 1], [1, 0]];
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
    let h = 0, t = 0;
    q[t++] = src;
    while (h < t) {
      const cur = q[h++];
      const cx = cur % width, cy = (cur - cx) / width;
      const nd = dist[rowOff + cur] + 1;
      for (let i = 0; i < 4; i += 1) {
        const nx = cx + dirs[i][0], ny = cy + dirs[i][1];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        if (!maze.isPacmanWalkable(nx, ny)) continue;
        const ni = ny * width + nx;
        if (dist[rowOff + ni] === -1) {
          dist[rowOff + ni] = nd;
          q[t++] = ni;
        }
      }
    }
  }
  const legalByIdx = new Array(total);
  for (let u = 0; u < total; u += 1) {
    const x = u % width, y = (u - x) / width;
    const list = [];
    for (const dir of DIRS) {
      const dx = dir === "LEFT" ? -1 : dir === "RIGHT" ? 1 : 0;
      const dy = dir === "UP" ? -1 : dir === "DOWN" ? 1 : 0;
      if (maze.isPacmanWalkable(x + dx, y + dy)) list.push(dir);
    }
    legalByIdx[u] = list;
  }
  const idxOfKey = (key) => {
    const c = key.indexOf(",");
    return Number(key.slice(c + 1)) * width + Number(key.slice(0, c));
  };
  return {
    width, height, total, dist, legalByIdx,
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

function ghostDistFrom(apsp, tileIdx, g) {
  const d = apsp.d(tileIdx, g.idx);
  if (d >= 0) return d;
  const tx = tileIdx % apsp.width;
  const ty = (tileIdx - tx) / apsp.width;
  return Math.abs(tx - g.x) + Math.abs(ty - g.y);
}

function isMoveSafe(engineCtx, state, dir, apsp, horizonTicks = 28) {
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
    const tx = sim.pacman.tile.x, ty = sim.pacman.tile.y;
    const legal = apsp.legalByIdx[apsp.idx(tx, ty)];
    if (
      legal.length >= 2 &&
      Math.abs(sim.pacman.position.x - (tx + 0.5)) + Math.abs(sim.pacman.position.y - (ty + 0.5)) < 0.08
    ) {
      const danger = activeDangerousGhosts(sim, apsp);
      if (danger.length > 0) {
        let bestD = legal[0], bestG = -1;
        for (const d2 of legal) {
          const n2 = stepTile(sim.pacman.tile, d2);
          const n2i = apsp.idx(n2.x, n2.y);
          let minG = 999;
          for (const g of danger) {
            const gd = ghostDistFrom(apsp, n2i, g);
            if (gd < minG) minG = gd;
          }
          if (minG > bestG) { bestG = minG; bestD = d2; }
        }
        engine.requestDirection(sim, bestD);
      }
    }
  }
  return sim.lives === startLives;
}

function runTourPolicy(engineCtx, seed, tour, params, maxTicks = 3400) {
  const { engine, types } = engineCtx;
  const state = engine.createGame({ seed });
  engine.startGame(state);
  const apsp = buildAPSP(state.maze);

  const actions = [];
  let won = false, powerPelletsEaten = 0;
  let lastDecisionKey = "";
  let tourPtr = 0;

  for (let t = 0; t < maxTicks; t += 1) {
    const cx = state.pacman.tile.x + 0.5;
    const cy = state.pacman.tile.y + 0.5;
    const distC = Math.abs(state.pacman.position.x - cx) + Math.abs(state.pacman.position.y - cy);
    const key = `${state.pacman.tile.x},${state.pacman.tile.y},${state.epoch}`;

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

      let targetIdx = tourPtr < tour.length ? tour[tourPtr] : curIdx;

      if (params.nearestOverrideDist > 0) {
        let nearD = 999, nearU = -1;
        for (const k of state.pellets) {
          const u = apsp.idxOfKey(k);
          const dd = apsp.d(curIdx, u);
          if (dd >= 0 && dd < nearD) { nearD = dd; nearU = u; }
        }
        if (nearU !== -1 && nearD <= params.nearestOverrideDist && apsp.d(curIdx, targetIdx) > nearD + params.overrideMargin) {
          targetIdx = nearU;
        }
      }

      if (curMinG <= params.powerPanicDist && state.powerPellets.size > 0) {
        let bestPow = -1, bestPowD = 999;
        for (const k of state.powerPellets) {
          const u = apsp.idxOfKey(k);
          const dd = apsp.d(curIdx, u);
          if (dd >= 0 && dd < bestPowD) { bestPowD = dd; bestPow = u; }
        }
        if (bestPow !== -1 && bestPowD <= params.powerSeekMax) targetIdx = bestPow;
      }

      const scored = legal.map((dir) => {
        const next = stepTile(tile, dir);
        const ni = apsp.idx(next.x, next.y);
        const nextKey = `${next.x},${next.y}`;
        let minG = 999, minNextG = 999;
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
        return { actions, won: false, ticks: state.tick, score: state.score, deaths: 1, pelletsEaten: state.pelletsEaten, powerPelletsEaten, ghostsEaten: state.ghostsEaten };
      } else if (ev.type === "LEVEL_CLEARED") {
        won = true;
      }
    }
    if (won || state.status === "GAME_OVER") break;
  }
  return { actions, won, ticks: state.tick, score: state.score, deaths: 0, pelletsEaten: state.pelletsEaten, powerPelletsEaten, ghostsEaten: state.ghostsEaten };
}

function polishMidTileReversals(engineCtx, seed, actions) {
  const { engine, types } = engineCtx;
  let curActions = actions.slice();
  let curVer = replayActions(engineCtx, seed, curActions);
  if (!curVer.won || curVer.deaths > 0) return { actions: curActions, ver: curVer, reversalsShaved: 0 };

  let shaved = 0;
  for (let pass = 0; pass < 4; pass += 1) {
    let improved = false;
    const state = engine.createGame({ seed });
    engine.startGame(state);
    const revEvents = [];
    for (let t = 0; t < curActions.length; t += 1) {
      const code = curActions[t];
      const prevDir = state.pacman.direction;
      const reqDir = code === "U" ? "UP" : code === "L" ? "LEFT" : code === "D" ? "DOWN" : code === "R" ? "RIGHT" : null;
      if (reqDir) engine.requestDirection(state, reqDir);
      const events = engine.stepGame(state, types.FIXED_DT_MS);
      const afterDir = state.pacman.direction;
      if (afterDir === oppDir(prevDir) && t >= 10) {
        revEvents.push({ tick: t, revCode: DIR_TO_CODE[afterDir] });
      }
      if (events.some((e) => e.type === "LEVEL_CLEARED")) break;
    }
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
            improved = true;
            break;
          }
        }
      }
    }
    if (!improved) break;
  }
  return { actions: curActions, ver: curVer, reversalsShaved: shaved };
}

function sampleTourCfg(rng, idx) {
  return {
    name: `ep_${idx}`,
    nearestOverrideDist: rng() < 0.55 ? 0 : 1 + Math.floor(rng() * 3),
    overrideMargin: 1 + Math.floor(rng() * 3),
    powerPanicDist: 2 + Math.floor(rng() * 5),
    powerSeekMax: 3 + Math.floor(rng() * 9),
    wStepPellet: rng() * 18,
    wPowerNeutral: (rng() - 0.5) * 30,
    revPenalty: rng() * 25,
    dangerRadius: 1 + Math.floor(rng() * 4),
    wDanger2: rng() < 0.25 ? 0 : 500 + rng() * 3500,
    wDangerNear: rng() * 220,
    wPredDanger: rng() > 0.35 ? rng() * 3500 : 0,
    safetyHorizon: rng() < 0.2 ? 0 : 18 + Math.floor(rng() * 28),
    safetyCheckDist: 3 + Math.floor(rng() * 5),
  };
}

if (!isMainThread) {
  const { seed, workerIdx, tours, trialsPerTour, maxTicksCap } = workerData;
  const engineCtx = loadEngine("/tmp/open-tas-jev-pacman-build");
  const rng = mulberry32(20261226 + seed * 10007 + workerIdx * 7919);
  let best = null;
  let evals = 0;

  for (let ti = 0; ti < tours.length; ti++) {
    const tObj = tours[ti];
    for (let i = 0; i < trialsPerTour; i++) {
      const cfg = sampleTourCfg(rng, `t${ti}_w${workerIdx}_${i}`);
      const res = runTourPolicy(engineCtx, seed, tObj.tour, cfg, maxTicksCap);
      evals += 1;
      if (res.won && res.deaths === 0 && res.pelletsEaten === 240 && res.powerPelletsEaten === 4) {
        if (!best || res.ticks < best.ticks || (res.ticks === best.ticks && res.score > best.score)) {
          best = {
            ticks: res.ticks, score: res.score, deaths: 0,
            pelletsEaten: 240, powerPelletsEaten: 4, ghostsEaten: res.ghostsEaten,
            actions: res.actions, method: `elite_tour_t${ti}_L${tObj.len}`, cfgName: cfg.name,
          };
        }
      }
    }
  }
  parentPort.postMessage({ workerIdx, evals, best });
  process.exit(0);
}

async function main() {
  const rawTours = JSON.parse(fs.readFileSync("/tmp/open-tas-jev-pacman-adapter/elite_tours.json", "utf-8"));
  // Include original top 12 + reversed top 6 (since TSP open path reversed can dodge ghosts differently!)
  const tours = rawTours.slice(0, 12).map(t => ({ len: t.len, tour: t.tour }));
  for (let i = 0; i < 6; i++) {
    tours.push({ len: rawTours[i].len, tour: rawTours[i].tour.slice().reverse() });
  }
  console.log(`Loaded ${tours.length} elite tours (best=${tours[0].len} tiles)`);

  const outDir = "/tmp/open-tas-jev-pacman-adapter/runs_v2";
  fs.mkdirSync(outDir, { recursive: true });
  const engineCtx = loadEngine("/tmp/open-tas-jev-pacman-build");
  const prevSummary = JSON.parse(fs.readFileSync(path.join(outDir, "summary_v2.json"), "utf-8"));

  const workers = 16;
  const trialsPerTour = 80;

  for (const seed of [42, 99]) {
    const prevBest = prevSummary.seeds[String(seed)].v2.ticks;
    console.log(`\n=== ELITE s${seed} (prev_v2=${prevBest}f) ===`);
    const ps = [];
    for (let w = 0; w < workers; w++) {
      ps.push(new Promise((res, rej) => {
        const wk = new Worker(__filename, {
          workerData: { seed, workerIdx: w, tours, trialsPerTour, maxTicksCap: prevBest + 80 },
        });
        wk.on("message", res);
        wk.on("error", rej);
      }));
    }
    const results = await Promise.all(ps);
    let evals = 0, best = null;
    for (const r of results) {
      evals += r.evals;
      if (r.best && (!best || r.best.ticks < best.ticks || (r.best.ticks === best.ticks && r.best.score > best.score))) {
        best = r.best;
      }
    }
    if (!best) {
      console.log(`  No improvement over ${prevBest}f in ${evals} evals`);
      continue;
    }
    const polished = polishMidTileReversals(engineCtx, seed, best.actions);
    console.log(`  Raw best: ${best.method}:${best.cfgName} -> ${best.ticks}f, score=${best.score}, evals=${evals}`);
    console.log(`  Polished: ${polished.ver.ticks}f (shaved ${best.ticks - polished.ver.ticks}f via ${polished.reversalsShaved} mid-tile rev), score=${polished.ver.score}`);

    if (polished.ver.ticks < prevBest || (polished.ver.ticks === prevBest && polished.ver.score > prevSummary.seeds[String(seed)].v2.score)) {
      const v = verifyDoubleRun(engineCtx, seed, polished.actions);
      const v1 = prevSummary.seeds[String(seed)].v1;
      const base = {
        42: { ticks: 3539, score: 4000, deaths: 2 },
        99: { ticks: 4135, score: 2800, deaths: 1 },
      }[seed];
      const savedVsV1 = v1.ticks - v.ticks;
      const pctVsV1 = Number(((savedVsV1 / v1.ticks) * 100).toFixed(2));
      const method = polished.reversalsShaved > 0 ? `${best.method}+midtile_rev` : best.method;
      const rec = buildSubmissionRecord({
        seed,
        agentId: "ext_js_jev_pacman_tas_v2",
        verified: v,
        notes: `v2 TAS polish (${method}, ${best.cfgName}): ${v1.ticks}f -> ${v.ticks}f (${savedVsV1}f faster vs v1, ${pctVsV1}%), ${v.deaths} deaths, score ${v.score} (delta ${v.score - v1.score} vs v1).`,
        extra: {
          version: "v2",
          optimizer: method,
          best_config: best.cfgName,
          optimizer_evals: evals,
          raw_best_ticks: best.ticks,
          midtile_reversals_shaved: polished.reversalsShaved,
          v1_frames: v1.ticks,
          v1_score: v1.score,
          frames_saved_vs_v1: savedVsV1,
          speedup_pct_vs_v1: pctVsV1,
          score_delta_vs_v1: v.score - v1.score,
          baseline_frames: base.ticks,
          baseline_score: base.score,
          baseline_deaths: base.deaths,
          frames_saved: base.ticks - v.ticks,
          speedup_pct: Number((((base.ticks - v.ticks) / base.ticks) * 100).toFixed(2)),
        },
      });
      const outPath = path.join(outDir, `ext_js_jev_pacman_tas_v2_s${seed}.json`);
      fs.writeFileSync(outPath, JSON.stringify(rec));
      prevSummary.seeds[String(seed)].v2 = {
        won: v.won, ticks: v.ticks, score: v.score, deaths: v.deaths,
        pellets_eaten: v.pelletsEaten, power_pellets_eaten: v.powerPelletsEaten, ghosts_eaten: v.ghostsEaten,
        optimizer: method, best_config: best.cfgName, optimizer_evals: evals,
        raw_best_ticks: best.ticks, midtile_reversals_shaved: polished.reversalsShaved,
        determinism_hash: v.determinismHash, actions_sha256: v.actionsSha256,
        verified_double_run: v.verifiedDoubleRun,
      };
      prevSummary.seeds[String(seed)].delta_vs_v1 = {
        frames_saved: savedVsV1, speedup_pct: pctVsV1,
        score_delta: v.score - v1.score, deaths_delta: v.deaths - v1.deaths,
      };
      prevSummary.seeds[String(seed)].delta_vs_baseline = {
        frames_saved: base.ticks - v.ticks,
        speedup_pct: Number((((base.ticks - v.ticks) / base.ticks) * 100).toFixed(2)),
        score_delta: v.score - base.score, deaths_delta: v.deaths - base.deaths,
      };
      console.log(`  NEW V2 RECORD s${seed}: ${v.ticks}f (vs v1: -${savedVsV1}f / -${pctVsV1}%), score=${v.score}, det=${v.determinismHash}`);
    } else {
      console.log(`  Did not beat prev_v2=${prevBest}f`);
    }
  }
  fs.writeFileSync(path.join(outDir, "summary_v2.json"), JSON.stringify(prevSummary, null, 2));
  console.log("\n=== ELITE DONE ===");
}

if (isMainThread) main().catch(e => { console.error(e); process.exit(1); });
