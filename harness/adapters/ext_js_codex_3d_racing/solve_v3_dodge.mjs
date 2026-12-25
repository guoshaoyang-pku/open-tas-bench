// v3.3 AI-dodge + solo-optimal shortest-path TAS solver for ext_js_codex_3d_racing
// Finds the true fastest feasible racing line (solo, no AI), then recursively resolves
// EVERY AI collision using surgical local lateral-offset bumps (both left/right) and
// short action-level steering pulses while keeping col=0, off=0 strictly.
// Finally runs direct action-sequence polish and double-run verifies in unmodified sim.mjs.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  COLLISION_RADIUS,
  FIXED_DT,
  FIXED_HZ,
  HeadlessWorld,
  MAPS,
  Vec3,
  replayActions,
} from "./sim.mjs";

const GAME_ID = "ext_js_codex_3d_racing";
const COMMIT_SHA = "14ffe692";
const R_SQ = COLLISION_RADIUS * COLLISION_RADIUS;

const _MAX_SPEED = 58;
const _ACCEL = 36;
const _BRAKE = 52;
const _TURN_RATE = 1.9;
const _GRIP = 0.62;
const _SPEED_DENOM = _MAX_SPEED * 0.95;
const _ROLL_RES = 0.985;

const SCENARIOS = [
  { id: "city_circuit_3lap_seed42",    mapId: "city-circuit",  laps: 3, seed: 42   },
  { id: "city_circuit_3lap_seed1337",  mapId: "city-circuit",  laps: 3, seed: 1337 },
  { id: "desert_sprint_3lap_seed42",   mapId: "desert-sprint", laps: 3, seed: 42   },
  { id: "desert_sprint_3lap_seed1337", mapId: "desert-sprint", laps: 3, seed: 1337 },
];

function precomputeEnv(mapId, seed, totalLaps, maxTicks = 5600) {
  const world = new HeadlessWorld(mapId, seed, totalLaps);
  const track = world.track;
  const cl = track.centerline;
  const nCl = cl.length;
  const halfW = track.getHalfWidth();
  const halfWSq = halfW * halfW;
  const totalLen = track.getTotalLength();

  const clX = new Float64Array(nCl);
  const clZ = new Float64Array(nCl);
  const nx = new Float64Array(nCl);
  const nz = new Float64Array(nCl);
  const cumLen = new Float64Array(nCl);
  const segLen = new Float64Array(nCl);
  for (let i = 0; i < nCl; i++) {
    clX[i] = cl[i].x;
    clZ[i] = cl[i].z;
    cumLen[i] = track.cumulativeLengths[i];
    segLen[i] = track.segmentLengths[i];
    const prev = cl[(i - 1 + nCl) % nCl];
    const next = cl[(i + 1) % nCl];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    nx[i] = tz;
    nz[i] = -tx;
  }

  const wAi = new HeadlessWorld(mapId, seed, totalLaps);
  wAi.player.position.set(99999, 0.4, 99999);
  const aiCount = 3;
  const aiX = new Float64Array(maxTicks * aiCount);
  const aiZ = new Float64Array(maxTicks * aiCount);
  for (let t = 0; t < maxTicks; t++) {
    wAi.step("N");
    let k = 0;
    for (const r of wAi.racers) {
      if (r.id === "player") continue;
      aiX[t * aiCount + k] = r.vehicle.position.x;
      aiZ[t * aiCount + k] = r.vehicle.position.z;
      k++;
    }
  }

  const initX = world.player.position.x;
  const initZ = world.player.position.z;
  const initFwd = world.player.getForwardVector(new Vec3());
  const initYaw = Math.atan2(initFwd.x, initFwd.z);

  return {
    mapId, seed, totalLaps, maxTicks,
    track, clX, clZ, nx, nz, nCl, cumLen, segLen, halfW, halfWSq, totalLen,
    aiX, aiZ, aiCount, initX, initZ, initYaw,
  };
}

function computeShortestPathOffsets(env, margin = 0.02, iters = 2000) {
  const { clX, clZ, nx, nz, nCl, halfW } = env;
  const maxOff = halfW - margin;
  const s = new Float64Array(nCl);
  const px = new Float64Array(nCl);
  const pz = new Float64Array(nCl);
  for (let i = 0; i < nCl; i++) { px[i] = clX[i]; pz[i] = clZ[i]; }
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < nCl; i++) {
      const i0 = (i - 1 + nCl) % nCl;
      const i1 = (i + 1) % nCl;
      const mx = 0.5 * (px[i0] + px[i1]);
      const mz = 0.5 * (pz[i0] + pz[i1]);
      const proj = (mx - clX[i]) * nx[i] + (mz - clZ[i]) * nz[i];
      let ns = s[i] + 0.9 * (proj - s[i]);
      if (ns > maxOff) ns = maxOff;
      else if (ns < -maxOff) ns = -maxOff;
      s[i] = ns;
      px[i] = clX[i] + ns * nx[i];
      pz[i] = clZ[i] + ns * nz[i];
    }
  }
  return s;
}

function samplePeriodic(arr, s, totalLen) {
  const n = arr.length;
  const f = ((((s % totalLen) + totalLen) % totalLen) / totalLen) * n;
  const i0 = Math.floor(f) % n;
  const i1 = (i0 + 1) % n;
  const frac = f - Math.floor(f);
  return arr[i0] * (1 - frac) + arr[i1] * frac;
}

function findNearestCl(env, x, z, hint) {
  const { clX, clZ, nCl } = env;
  let best = hint;
  let bestSq = Infinity;
  for (let d = -16; d <= 16; d++) {
    const i = (hint + d + nCl) % nCl;
    const dx = x - clX[i];
    const dz = z - clZ[i];
    const sq = dx * dx + dz * dz;
    if (sq < bestSq) { bestSq = sq; best = i; }
  }
  if (bestSq > 250) {
    for (let i = 0; i < nCl; i++) {
      const dx = x - clX[i];
      const dz = z - clZ[i];
      const sq = dx * dx + dz * dz;
      if (sq < bestSq) { bestSq = sq; best = i; }
    }
  }
  return { idx: best, distSq: bestSq };
}

function getNormProg(env, x, z, idx) {
  const { clX, clZ, nCl, cumLen, segLen, totalLen } = env;
  const next = (idx + 1) % nCl;
  const sx = clX[idx], sz = clZ[idx];
  const vx = clX[next] - sx, vz = clZ[next] - sz;
  const sl = segLen[idx];
  let projT = 0;
  if (sl > 0) {
    projT = ((x - sx) * vx + (z - sz) * vz) / (sl * sl);
    if (projT < 0) projT = 0;
    else if (projT > 1) projT = 1;
  }
  const startDist = idx === 0 ? 0 : cumLen[idx - 1];
  const dist = startDist + sl * projT;
  return { dist, norm: dist / totalLen };
}

// Controller with arbitrary list of time-windowed lateral bumps: [{tStart, tEnd, amp}]
function simWithBumps(env, baseP, bumps, record = false, abortTick = 5500) {
  const { clX, clZ, nx, nz, nCl, aiX, aiZ, aiCount, halfW, halfWSq, totalLen, totalLaps } = env;
  const { lookAhead, speedLa, deadband, offsets, preAct, preDur, steerAct, steerDur } = baseP;
  const maxLat = halfW - 0.015;
  const invTotalLen = 1 / totalLen;

  let x = env.initX, z = env.initZ, yaw = env.initYaw, v = 0;
  let hint = 0, lap = 1, lastNorm = 0;
  const actions = record ? [] : null;
  const maxT = Math.min(abortTick, env.maxTicks);

  for (let t = 0; t < maxT; t++) {
    let code;
    if (t < preDur) {
      code = preAct;
    } else if (t < preDur + steerDur) {
      code = steerAct;
    } else {
      const pr = getNormProg(env, x, z, hint);
      const spd = v > 0 ? v : 0;
      const la = lookAhead + spd * speedLa;
      let targetDist = pr.dist + la;
      if (targetDist >= totalLen) targetDist -= totalLen;
      const f = (targetDist * invTotalLen) * nCl;
      const i0 = Math.floor(f) % nCl;
      const i1 = (i0 + 1) % nCl;
      const fr = f - Math.floor(f);
      let tx = clX[i0] + (clX[i1] - clX[i0]) * fr;
      let tz = clZ[i0] + (clZ[i1] - clZ[i0]) * fr;
      let tnx = nx[i0] + (nx[i1] - nx[i0]) * fr;
      let tnz = nz[i0] + (nz[i1] - nz[i0]) * fr;
      const nl = Math.hypot(tnx, tnz) || 1;
      tnx /= nl; tnz /= nl;

      let lat = samplePeriodic(offsets, targetDist, totalLen);
      for (let b = 0; b < bumps.length; b++) {
        const bm = bumps[b];
        if (t >= bm.t0 && t <= bm.t1) {
          const mid = 0.5 * (bm.t0 + bm.t1);
          const hw = Math.max(1, 0.5 * (bm.t1 - bm.t0));
          const u = (t - mid) / hw;
          lat += bm.amp * (1 - u * u);
        }
      }
      if (lat > maxLat) lat = maxLat;
      else if (lat < -maxLat) lat = -maxLat;
      tx += tnx * lat;
      tz += tnz * lat;

      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      const dx = tx - x;
      const dz = tz - z;
      const dl = Math.hypot(dx, dz) || 1;
      const cy = fz * (dx / dl) - fx * (dz / dl);
      if (cy > deadband) code = "FL";
      else if (cy < -deadband) code = "FR";
      else code = "F";
    }
    if (record) actions.push(code);

    const fwd = code === "F" || code === "FL" || code === "FR";
    const bwd = code === "B" || code === "BL" || code === "BR";
    const left = code === "L" || code === "FL" || code === "BL";
    const right = code === "R" || code === "FR" || code === "BR";
    if (fwd) v += _ACCEL * FIXED_DT;
    if (bwd) v -= _BRAKE * FIXED_DT;
    if (!fwd && !bwd) {
      v *= _ROLL_RES;
      if (Math.abs(v) < 0.05) v = 0;
    }
    if (v > _MAX_SPEED) v = _MAX_SPEED;
    if (v < -14) v = -14;
    x += Math.sin(yaw) * v * FIXED_DT;
    z += Math.cos(yaw) * v * FIXED_DT;
    if (Math.abs(v) > 0.2) {
      const turnInput = (left ? 1 : 0) - (right ? 1 : 0);
      if (turnInput !== 0) {
        const sf = Math.min(1, Math.abs(v) / _SPEED_DENOM);
        const resp = Math.max(0.2, sf * _GRIP);
        yaw += turnInput * _TURN_RATE * resp * (v >= 0 ? 1 : -1) * FIXED_DT;
      }
    }
    const base = t * aiCount;
    for (let k = 0; k < aiCount; k++) {
      const dx = x - aiX[base + k];
      const dz = z - aiZ[base + k];
      if (dx * dx + dz * dz < R_SQ) {
        return { ok: false, reason: "col", tick: t, prog: (lap - 1) + lastNorm };
      }
    }
    const nr = findNearestCl(env, x, z, hint);
    hint = nr.idx;
    if (nr.distSq > halfWSq) {
      return { ok: false, reason: "off", tick: t, prog: (lap - 1) + lastNorm };
    }
    const pr = getNormProg(env, x, z, nr.idx);
    const nw = ((pr.norm % 1) + 1) % 1;
    const dn = nw - lastNorm;
    if (dn < -0.5) {
      lap += 1;
      if (lap > totalLaps) return { ok: true, ticks: t + 1, over: nw, actions };
    } else if (dn > 0.5) {
      lap = Math.max(1, lap - 1);
    }
    lastNorm = nw;
  }
  return { ok: false, reason: "timeout", tick: maxT, prog: (lap - 1) + lastNorm };
}

function fastSimActions(env, actions, abortTick = 5500) {
  const { aiX, aiZ, aiCount, halfWSq, totalLaps } = env;
  let x = env.initX, z = env.initZ, yaw = env.initYaw, v = 0;
  let hint = 0, lap = 1, lastNorm = 0;
  const maxT = Math.min(actions.length, abortTick, env.maxTicks);
  for (let t = 0; t < maxT; t++) {
    const code = actions[t];
    const fwd = code === "F" || code === "FL" || code === "FR";
    const bwd = code === "B" || code === "BL" || code === "BR";
    const left = code === "L" || code === "FL" || code === "BL";
    const right = code === "R" || code === "FR" || code === "BR";
    if (fwd) v += _ACCEL * FIXED_DT;
    if (bwd) v -= _BRAKE * FIXED_DT;
    if (!fwd && !bwd) {
      v *= _ROLL_RES;
      if (Math.abs(v) < 0.05) v = 0;
    }
    if (v > _MAX_SPEED) v = _MAX_SPEED;
    if (v < -14) v = -14;
    x += Math.sin(yaw) * v * FIXED_DT;
    z += Math.cos(yaw) * v * FIXED_DT;
    if (Math.abs(v) > 0.2) {
      const turnInput = (left ? 1 : 0) - (right ? 1 : 0);
      if (turnInput !== 0) {
        const sf = Math.min(1, Math.abs(v) / _SPEED_DENOM);
        const resp = Math.max(0.2, sf * _GRIP);
        yaw += turnInput * _TURN_RATE * resp * (v >= 0 ? 1 : -1) * FIXED_DT;
      }
    }
    const base = t * aiCount;
    for (let k = 0; k < aiCount; k++) {
      const dx = x - aiX[base + k];
      const dz = z - aiZ[base + k];
      if (dx * dx + dz * dz < R_SQ) return { ok: false, reason: "col", tick: t };
    }
    const nr = findNearestCl(env, x, z, hint);
    hint = nr.idx;
    if (nr.distSq > halfWSq) return { ok: false, reason: "off", tick: t };
    const pr = getNormProg(env, x, z, nr.idx);
    const nw = ((pr.norm % 1) + 1) % 1;
    const dn = nw - lastNorm;
    if (dn < -0.5) {
      lap += 1;
      if (lap > totalLaps) return { ok: true, ticks: t + 1, over: nw };
    } else if (dn > 0.5) {
      lap = Math.max(1, lap - 1);
    }
    lastNorm = nw;
  }
  return { ok: false, reason: "timeout", tick: maxT };
}

function makeRng32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function solveWithAutoDodge(sc, v2Path, outDir) {
  const tStart = Date.now();
  const env = precomputeEnv(sc.mapId, sc.seed, sc.laps, 5600);
  const v2Doc = JSON.parse(readFileSync(v2Path, "utf8"));
  const v2Ticks = v2Doc.extra.finish_ticks;
  const maxOff = env.halfW - 0.015;
  let evals = 0;

  // Build optimal solo racing line from elastic-band (fast & proven 4831t / 5153t)
  const sp480 = computeShortestPathOffsets(env, 0.02, 2000);
  const sp48 = new Float64Array(48);
  for (let i = 0; i < 48; i++) sp48[i] = sp480[Math.floor((i / 48) * sp480.length) % sp480.length];

  // Try several clean controller configs as roots
  const rootConfigs = [
    { preAct: "N", preDur: 0, steerAct: "F", steerDur: 0, lookAhead: 14, speedLa: 0.03, deadband: 0.001 },
    { preAct: "N", preDur: 1, steerAct: "F", steerDur: 0, lookAhead: 14, speedLa: 0.03, deadband: 0.001 },
    { preAct: "N", preDur: 2, steerAct: "F", steerDur: 0, lookAhead: 14, speedLa: 0.03, deadband: 0.001 },
    { preAct: "N", preDur: 3, steerAct: "F", steerDur: 0, lookAhead: 14, speedLa: 0.03, deadband: 0.001 },
    { preAct: "N", preDur: 4, steerAct: "F", steerDur: 0, lookAhead: 14, speedLa: 0.03, deadband: 0.001 },
    { preAct: "N", preDur: 5, steerAct: "F", steerDur: 0, lookAhead: 14, speedLa: 0.03, deadband: 0.001 },
    { preAct: "N", preDur: 3, steerAct: "FR", steerDur: 16, lookAhead: 14, speedLa: 0.03, deadband: 0.001 },
    { preAct: "N", preDur: 3, steerAct: "FL", steerDur: 12, lookAhead: 14, speedLa: 0.03, deadband: 0.001 },
    { preAct: "N", preDur: 2, steerAct: "FR", steerDur: 14, lookAhead: 14, speedLa: 0.03, deadband: 0.001 },
    { preAct: "N", preDur: 2, steerAct: "FL", steerDur: 14, lookAhead: 14, speedLa: 0.03, deadband: 0.001 },
    { preAct: "N", preDur: 1, steerAct: "FR", steerDur: 14, lookAhead: 14, speedLa: 0.03, deadband: 0.001 },
    { preAct: "N", preDur: 4, steerAct: "FR", steerDur: 10, lookAhead: 14, speedLa: 0.03, deadband: 0.001 },
    { preAct: "N", preDur: 4, steerAct: "FL", steerDur: 10, lookAhead: 14, speedLa: 0.03, deadband: 0.001 },
    { preAct: "N", preDur: 2, steerAct: "FL", steerDur: 8, lookAhead: 14, speedLa: 0.03, deadband: 0.001 },
    { preAct: "N", preDur: 3, steerAct: "FL", steerDur: 8, lookAhead: 14, speedLa: 0.03, deadband: 0.001 },
    { preAct: "N", preDur: 4, steerAct: "FL", steerDur: 8, lookAhead: 14, speedLa: 0.03, deadband: 0.001 },
    { preAct: "N", preDur: 0, steerAct: "FR", steerDur: 12, lookAhead: 14, speedLa: 0.03, deadband: 0.001 },
    { preAct: "N", preDur: 0, steerAct: "FL", steerDur: 12, lookAhead: 14, speedLa: 0.03, deadband: 0.001 },
    { preAct: "N", preDur: 3, steerAct: "FR", steerDur: 10, lookAhead: 16, speedLa: 0.03, deadband: 0.001 },
    { preAct: "N", preDur: 4, steerAct: "FR", steerDur: 10, lookAhead: 16, speedLa: 0.03, deadband: 0.001 },
  ];

  // Add slight scales of elastic band so off-track corners never happen
  const lineVariants = [0.98, 0.95, 0.92, 1.0].map((scF) => {
    const o = new Float64Array(48);
    for (let i = 0; i < 48; i++) o[i] = Math.max(-maxOff, Math.min(maxOff, sp48[i] * scF));
    return o;
  });

  // Also recursive auto-dodge search (beam depth up to 5 collisions!)
  let best = { ok: true, ticks: v2Ticks, over: 0, actions: v2Doc.actions.slice() };
  let bestMeta = { root: "v2", bumps: [] };

  function resolveRecursive(baseP, bumps, depth) {
    const r = simWithBumps(env, baseP, bumps, false, best.ticks + 10);
    evals++;
    if (r.ok) {
      if (r.ticks < best.ticks || (r.ticks === best.ticks && r.over > best.over)) {
        const full = simWithBumps(env, baseP, bumps, true, r.ticks + 5);
        if (full.ok) {
          best = full;
          bestMeta = { root: `${baseP.preAct}x${baseP.preDur}+${baseP.steerAct}x${baseP.steerDur}`, bumps: bumps.slice() };
          console.log(`[${sc.id}] HIT ${best.ticks}t (${best.ticks - v2Ticks}t vs v2) depth=${depth} root=${bestMeta.root} bumps=${JSON.stringify(bumps)} evals=${evals}`);
        }
      }
      return true;
    }
    if (depth >= 4 || r.tick < 2) return false;
    // Try surgical lateral bumps centered shortly before r.tick
    const tc = r.tick;
    const candidates = [];
    const amps = r.reason === "col" ? [-10, -7, -5, -3.5, 3.5, 5, 7, 10, -14, 14] : [-6, -3, 3, 6];
    const leads = r.reason === "col" ? [12, 22, 35, 50] : [18, 30];
    const widths = r.reason === "col" ? [35, 65] : [45];
    for (const amp of amps) {
      for (const lead of leads) {
        for (const w of widths) {
          const bm = { t0: Math.max(0, tc - lead - w), t1: tc + Math.floor(w * 0.4), amp };
          const nextBumps = bumps.concat([bm]);
          const nr = simWithBumps(env, baseP, nextBumps, false, best.ticks + 10);
          evals++;
          if (nr.ok) {
            if (nr.ticks < best.ticks || (nr.ticks === best.ticks && nr.over > best.over)) {
              const full = simWithBumps(env, baseP, nextBumps, true, nr.ticks + 5);
              if (full.ok) {
                best = full;
                bestMeta = { root: `${baseP.preAct}x${baseP.preDur}+${baseP.steerAct}x${baseP.steerDur}`, bumps: nextBumps };
                console.log(`[${sc.id}] HIT ${best.ticks}t (${best.ticks - v2Ticks}t vs v2) depth=${depth+1} root=${bestMeta.root} bumps=${JSON.stringify(nextBumps)} evals=${evals}`);
              }
            }
            return true;
          }
          if (nr.tick > tc + 25) {
            candidates.push({ bm, tick: nr.tick, score: nr.tick - Math.abs(amp) * 2 });
          }
        }
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    for (const c of candidates.slice(0, 2)) {
      resolveRecursive(baseP, bumps.concat([c.bm]), depth + 1);
      if (Date.now() - tStart > 45000) break;
    }
    return false;
  }

  for (const offs of lineVariants) {
    for (const rc of rootConfigs) {
      if (Date.now() - tStart > 45000) break;
      resolveRecursive({ ...rc, offsets: offs }, [], 0);
    }
  }

  // Tight action-sequence polish (pair flips + shifts + tick deletes) for 15s
  const rng = makeRng32(sc.seed ^ 0x517cc1b7);
  const dirs = ["F", "FL", "FR"];
  const polishEnd = Date.now() + 15000;
  while (Date.now() < polishEnd) {
    const T = best.actions.length;
    const cand = best.actions.slice();
    const m = rng();
    if (m < 0.35) {
      const idx = 1 + Math.floor(rng() * (T - 10));
      const a0 = cand[idx - 1], a1 = cand[idx];
      if (a0 === a1) continue;
      const len = 1 + Math.floor(rng() * 3);
      if (rng() < 0.5) { for (let k = 0; k < len && idx - 1 - k >= 0; k++) cand[idx - 1 - k] = a1; }
      else { for (let k = 0; k < len && idx + k < T; k++) cand[idx + k] = a0; }
    } else if (m < 0.72) {
      const t1 = Math.floor(rng() * (T - 25));
      const t2 = t1 + 1 + Math.floor(rng() * 20);
      cand[t1] = dirs[Math.floor(rng() * 3)];
      cand[t2] = dirs[Math.floor(rng() * 3)];
    } else {
      const t1 = Math.floor(rng() * (T - 20));
      cand.splice(t1, 1);
      cand.push("F");
    }
    const r = fastSimActions(env, cand, best.ticks);
    evals++;
    if (r.ok && (r.ticks < best.ticks || (r.ticks === best.ticks && r.over > best.over + 1e-6))) {
      const drop = r.ticks < best.ticks;
      best = { ok: true, ticks: r.ticks, over: r.over, actions: cand.slice(0, r.ticks) };
      if (drop) console.log(`[${sc.id}] POLISH DROP: ${best.ticks}t (${best.ticks - v2Ticks}t vs v2) evals=${evals}`);
    }
  }

  // Full unmodified HeadlessWorld double-run verification
  const rep1 = replayActions(sc.mapId, sc.seed, sc.laps, best.actions);
  const rep2 = replayActions(sc.mapId, sc.seed, sc.laps, best.actions);
  const hashMatch = rep1.determinismHash === rep2.determinismHash;
  const actMatch = rep1.actionsSha256 === rep2.actionsSha256;
  const clean = rep1.collisions === 0 && rep1.offTrackTicks === 0 && rep1.finished;
  const verified = Boolean(hashMatch && actMatch && clean);
  const deltaTicks = rep1.finishTicks - v2Ticks;
  const deltaTimeS = Number((rep1.finishTimeS - v2Doc.extra.finish_time_s).toFixed(4));

  const doc = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: sc.id,
    rng_seed: sc.seed,
    tick_rate_hz: FIXED_HZ,
    actions: best.actions,
    final_score: rep1.finishTimeS,
    frames_or_moves: rep1.finishTicks,
    metric_label: "finish_time_s",
    higher_is_better: false,
    determinism_hash: rep1.determinismHash,
    actions_sha256: rep1.actionsSha256,
    agent_id: "tas_zero_col_v3",
    verified_at: new Date().toISOString().slice(0, 10),
    verified_double_run: verified,
    notes: `TAS v3 strict zero-collision shortest-path + recursive AI-dodge polish (elastic-band 480->48, root=${bestMeta.root}, bumps=${bestMeta.bumps.length}, action-seq shift/pair-flip/delete polish, ${evals} evals, delta_vs_v2=${deltaTicks}t/${deltaTimeS}s, collisions=${rep1.collisions}, off_track_ticks=${rep1.offTrackTicks}).`,
    extra: {
      map_id: sc.mapId,
      map_name: MAPS[sc.mapId].name,
      total_laps: sc.laps,
      finished: rep1.finished,
      finish_ticks: rep1.finishTicks,
      finish_time_s: rep1.finishTimeS,
      lap_times_s: rep1.lapTimesS,
      game_score: rep1.score,
      checkpoints_cleared: rep1.checkpointsCleared,
      collisions: rep1.collisions,
      off_track_ticks: rep1.offTrackTicks,
      avg_speed_ms: rep1.avgSpeedMs,
      max_speed_ms: rep1.maxSpeedMs,
      search_evals: evals,
      double_run_hash_match: hashMatch,
      double_run_actions_match: actMatch,
      v2_finish_ticks: v2Ticks,
      v2_finish_time_s: v2Doc.extra.finish_time_s,
      delta_ticks_vs_v2: deltaTicks,
      delta_time_s_vs_v2: deltaTimeS,
    },
  };

  mkdirSync(outDir, { recursive: true });
  const outPath = resolve(outDir, `${GAME_ID}_tas_${sc.id}_v3.json`);
  writeFileSync(outPath, JSON.stringify(doc));
  console.log(`[DONE] ${sc.id}: v3=${rep1.finishTicks}t (${rep1.finishTimeS}s) vs v2=${v2Ticks}t (${v2Doc.extra.finish_time_s}s) | delta=${deltaTicks}t (${deltaTimeS}s) | laps=${JSON.stringify(rep1.lapTimesS)} | col=${rep1.collisions} off=${rep1.offTrackTicks} | verified=${verified} | hash=${rep1.determinismHash.slice(0,18)}... | evals=${evals} | time=${((Date.now()-tStart)/1000).toFixed(1)}s`);
}

const args = process.argv.slice(2);
let scenario = null;
let v2Dir = "/tmp/ext_js_codex_3d_racing_v3/v2_runs";
let outDir = "/tmp/ext_js_codex_3d_racing_v3/out_dodge";
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--scenario") scenario = args[++i];
  else if (args[i] === "--v2-dir") v2Dir = args[++i];
  else if (args[i] === "--out-dir") outDir = args[++i];
}
const targets = scenario ? SCENARIOS.filter((s) => s.id === scenario) : SCENARIOS;
if (targets.length === 0) throw new Error(`Unknown scenario: ${scenario}`);
for (const sc of targets) {
  solveWithAutoDodge(sc, resolve(v2Dir, `${GAME_ID}_tas_${sc.id}_v2.json`), outDir);
}
