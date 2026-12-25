// v3.2 strict zero-collision, zero-off-track TAS optimizer for ext_js_codex_3d_racing
// Stage A: Optimize shortest feasible racing line (ignoring AI first) with elastic-band + 48->96 sector CD.
// Stage B: Full-grid launch-dodge sweep around AI cars with exact precomputed AI trajectories.
// Stage C: Joint 96-sector + lookAhead/deadband/launch CD strictly enforcing col=0, off=0.
// Stage D: Direct action-sequence segment-wise polish (progress-past-line tie-break + pair flips + shifts).
// Stage E: Full unmodified HeadlessWorld (sim.mjs) double-run verification.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  COLLISION_RADIUS,
  FIXED_DT,
  FIXED_HZ,
  HeadlessWorld,
  MAPS,
  Vec3,
  hashActions,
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

  // Exact AI trajectories (player isolated far away -> zero collision interference)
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
    aiX, aiZ, aiCount,
    initX, initZ, initYaw,
  };
}

function computeShortestPathOffsets(env, margin = 0.06, iters = 1500) {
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

// Fast exact player simulation over action array (returns overshoot norm on finish for smooth tie-breaking)
function fastSimActions(env, actions, abortTick = 5500, checkAi = true) {
  const { aiX, aiZ, aiCount, halfWSq, totalLaps } = env;
  let x = env.initX, z = env.initZ, yaw = env.initYaw, v = 0;
  let hint = 0;
  let lap = 1;
  let lastNorm = 0;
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
    if (checkAi) {
      const base = t * aiCount;
      for (let k = 0; k < aiCount; k++) {
        const dx = x - aiX[base + k];
        const dz = z - aiZ[base + k];
        if (dx * dx + dz * dz < R_SQ) {
          return { ok: false, reason: "col", tick: t, prog: (lap - 1) + lastNorm };
        }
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
      if (lap > totalLaps) {
        return { ok: true, finished: true, ticks: t + 1, over: nw };
      }
    } else if (dn > 0.5) {
      lap = Math.max(1, lap - 1);
    }
    lastNorm = nw;
  }
  return { ok: false, reason: "timeout", tick: maxT, prog: (lap - 1) + lastNorm };
}

function fastSimController(env, params, recordActions = false, abortTick = 5500, checkAi = true) {
  const { clX, clZ, nx, nz, nCl, aiX, aiZ, aiCount, halfW, halfWSq, totalLen, totalLaps } = env;
  const {
    lookAhead, speedLa, deadband, offsets,
    preAct, preDur, steerAct, steerDur, steer2Act = "F", steer2Dur = 0,
    lap1Off = 0, lap1End = 0,
  } = params;
  const maxLat = halfW - 0.015;
  const invTotalLen = 1 / totalLen;

  let x = env.initX, z = env.initZ, yaw = env.initYaw, v = 0;
  let hint = 0;
  let lap = 1;
  let lastNorm = 0;
  const actions = recordActions ? [] : null;
  const maxT = Math.min(abortTick, env.maxTicks);

  for (let t = 0; t < maxT; t++) {
    let code;
    if (t < preDur) {
      code = preAct;
    } else if (t < preDur + steerDur) {
      code = steerAct;
    } else if (steer2Dur > 0 && t < preDur + steerDur + steer2Dur) {
      code = steer2Act;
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
      if (t < lap1End && lap1Off !== 0) {
        lat += lap1Off * (1 - t / lap1End);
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
    if (recordActions) actions.push(code);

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
    if (checkAi) {
      const base = t * aiCount;
      for (let k = 0; k < aiCount; k++) {
        const dx = x - aiX[base + k];
        const dz = z - aiZ[base + k];
        if (dx * dx + dz * dz < R_SQ) {
          return { ok: false, reason: "col", tick: t, prog: (lap - 1) + lastNorm };
        }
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
      if (lap > totalLaps) {
        return { ok: true, finished: true, ticks: t + 1, over: nw, actions };
      }
    } else if (dn > 0.5) {
      lap = Math.max(1, lap - 1);
    }
    lastNorm = nw;
  }
  return { ok: false, reason: "timeout", tick: maxT, prog: (lap - 1) + lastNorm };
}

function isBetterRes(cand, best) {
  if (!best) return true;
  if (cand.ok !== best.ok) return cand.ok;
  if (cand.ok) {
    if (cand.ticks !== best.ticks) return cand.ticks < best.ticks;
    return cand.over > best.over;
  }
  return cand.prog > best.prog;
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

function solveScenario(sc, v2Path, outDir, budgetMs = 120000) {
  const tStart = Date.now();
  const env = precomputeEnv(sc.mapId, sc.seed, sc.laps, 5600);
  const v2Doc = JSON.parse(readFileSync(v2Path, "utf8"));
  const v2Ticks = v2Doc.extra.finish_ticks;
  const v2Check = fastSimActions(env, v2Doc.actions, 5600, true);
  if (!v2Check.ok || v2Check.ticks !== v2Ticks) {
    throw new Error(`FastSim mismatch vs v2 on ${sc.id}: got ${JSON.stringify(v2Check)}, expected ${v2Ticks}`);
  }
  let evals = 0;
  const maxOff = env.halfW - 0.015;

  // --- Stage A: Pure shortest-path racing line (NO AI check) ---
  const sp480 = computeShortestPathOffsets(env, 0.02, 2000);
  const ds = (src, n) => {
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = src[Math.floor((i / n) * src.length) % src.length];
    return out;
  };
  const sp48 = ds(sp480, 48);
  let soloBestRes = null;
  let soloBestParams = null;

  for (const scF of [0.78, 0.85, 0.90, 0.95, 0.98, 1.0]) {
    const offs = new Float64Array(48);
    for (let i = 0; i < 48; i++) offs[i] = Math.max(-maxOff, Math.min(maxOff, sp48[i] * scF));
    for (const la of [14, 18, 22, 26, 32]) {
      for (const sla of [0, 0.03, 0.06]) {
        for (const db of [0.001, 0.003, 0.008]) {
          const p = { preAct: "F", preDur: 0, steerAct: "F", steerDur: 0, lookAhead: la, speedLa: sla, deadband: db, offsets: offs };
          const r = fastSimController(env, p, false, 5400, false);
          evals++;
          if (isBetterRes(r, soloBestRes)) {
            soloBestRes = r;
            soloBestParams = { ...p, offsets: new Float64Array(offs) };
          }
        }
      }
    }
  }
  // 48-sector CD for pure shortest line (NO AI)
  for (const step of [2.0, 1.0, 0.5, 0.25, 0.12]) {
    for (let pass = 0; pass < 3; pass++) {
      let imp = false;
      for (let i = 0; i < 48; i++) {
        for (const dir of [-1, 1]) {
          const orig = soloBestParams.offsets[i];
          const nv = Math.max(-maxOff, Math.min(maxOff, orig + dir * step));
          if (Math.abs(nv - orig) < 1e-6) continue;
          soloBestParams.offsets[i] = nv;
          const r = fastSimController(env, soloBestParams, false, soloBestRes.ok ? soloBestRes.ticks : 5400, false);
          evals++;
          if (isBetterRes(r, soloBestRes)) {
            soloBestRes = r;
            imp = true;
          } else {
            soloBestParams.offsets[i] = orig;
          }
        }
      }
      if (!imp) break;
    }
  }
  console.log(`[${sc.id}] Stage A solo (no AI): ${soloBestRes.ok ? `${soloBestRes.ticks}t (${(soloBestRes.ticks*FIXED_DT).toFixed(4)}s)` : `fail@${soloBestRes.prog.toFixed(2)}`} vs v2=${v2Ticks}t | la=${soloBestParams.lookAhead} sla=${soloBestParams.speedLa} db=${soloBestParams.deadband} evals=${evals}`);

  // --- Stage B: Full launch-dodge sweep around AI cars using the optimal solo line ---
  let bestCtrlRes = null;
  let bestCtrlParams = null;

  const tryLaunch = (p) => {
    const r = fastSimController(env, p, false, bestCtrlRes && bestCtrlRes.ok ? bestCtrlRes.ticks : 5400, true);
    evals++;
    if (isBetterRes(r, bestCtrlRes)) {
      bestCtrlRes = r;
      bestCtrlParams = { ...p, offsets: new Float64Array(p.offsets) };
    }
  };

  for (const preAct of ["N", "B", "L", "R"]) {
    const pdList = preAct === "N" ? [0, 1, 2, 3, 4, 5, 6, 7, 8] : [1, 2, 3, 4, 5, 6];
    for (const preDur of pdList) {
      for (const steerAct of ["F", "FL", "FR"]) {
        const sdList = steerAct === "F" ? [0] : [4, 8, 12, 16, 20, 26, 34, 44, 56];
        for (const steerDur of sdList) {
          for (const steer2Act of ["F", "FL", "FR"]) {
            const s2List = steer2Act === "F" ? [0] : [8, 16, 28, 40];
            for (const steer2Dur of s2List) {
              tryLaunch({
                preAct, preDur, steerAct, steerDur, steer2Act, steer2Dur,
                lookAhead: soloBestParams.lookAhead,
                speedLa: soloBestParams.speedLa,
                deadband: soloBestParams.deadband,
                offsets: soloBestParams.offsets,
              });
            }
          }
        }
      }
    }
  }

  // Also test lap1 lateral bias with the top offset scales
  for (const scF of [0.95, 0.98, 1.0]) {
    const offs = new Float64Array(48);
    for (let i = 0; i < 48; i++) offs[i] = Math.max(-maxOff, Math.min(maxOff, soloBestParams.offsets[i] * scF));
    for (const preDur of [0, 1, 2, 3, 4, 5, 6]) {
      for (const steerAct of ["F", "FL", "FR"]) {
        for (const steerDur of (steerAct === "F" ? [0] : [8, 14, 22, 32])) {
          for (const l1off of [-6, -3, 0, 3, 6]) {
            tryLaunch({
              preAct: "N", preDur, steerAct, steerDur, steer2Act: "F", steer2Dur: 0,
              lap1Off: l1off, lap1End: 260,
              lookAhead: soloBestParams.lookAhead,
              speedLa: soloBestParams.speedLa,
              deadband: soloBestParams.deadband,
              offsets: offs,
            });
          }
        }
      }
    }
  }

  console.log(`[${sc.id}] Stage B launch sweep (AI on): ${bestCtrlRes && bestCtrlRes.ok ? `${bestCtrlRes.ticks}t` : `fail@${bestCtrlRes ? bestCtrlRes.prog.toFixed(2) : -1}`} launch=${bestCtrlParams.preAct}x${bestCtrlParams.preDur}+${bestCtrlParams.steerAct}x${bestCtrlParams.steerDur}+${bestCtrlParams.steer2Act}x${bestCtrlParams.steer2Dur} evals=${evals} elapsed=${((Date.now()-tStart)/1000).toFixed(1)}s`);

  // --- Stage C: Joint 48->96 sector + lookAhead/deadband/launch CD with AI ON ---
  for (const step of [2.0, 1.0, 0.5, 0.25, 0.12]) {
    for (let pass = 0; pass < 3; pass++) {
      let imp = false;
      for (let i = 0; i < 48; i++) {
        for (const dir of [-1, 1]) {
          const orig = bestCtrlParams.offsets[i];
          const nv = Math.max(-maxOff, Math.min(maxOff, orig + dir * step));
          if (Math.abs(nv - orig) < 1e-6) continue;
          bestCtrlParams.offsets[i] = nv;
          const r = fastSimController(env, bestCtrlParams, false, bestCtrlRes.ok ? bestCtrlRes.ticks : 5400, true);
          evals++;
          if (isBetterRes(r, bestCtrlRes)) {
            bestCtrlRes = r;
            imp = true;
          } else {
            bestCtrlParams.offsets[i] = orig;
          }
        }
      }
      if (!imp || Date.now() - tStart > budgetMs * 0.5) break;
    }
  }

  // Upsample to 96 sectors + micro-polish
  const up96 = new Float64Array(96);
  for (let i = 0; i < 96; i++) up96[i] = samplePeriodic(bestCtrlParams.offsets, (i / 96) * env.totalLen, env.totalLen);
  bestCtrlParams.offsets = up96;
  for (const step of [0.8, 0.4, 0.2, 0.1]) {
    let imp = false;
    for (let i = 0; i < 96; i++) {
      for (const dir of [-1, 1]) {
        const orig = bestCtrlParams.offsets[i];
        const nv = Math.max(-maxOff, Math.min(maxOff, orig + dir * step));
        if (Math.abs(nv - orig) < 1e-6) continue;
        bestCtrlParams.offsets[i] = nv;
        const r = fastSimController(env, bestCtrlParams, false, bestCtrlRes.ok ? bestCtrlRes.ticks : 5400, true);
        evals++;
        if (isBetterRes(r, bestCtrlRes)) {
          bestCtrlRes = r;
          imp = true;
        } else {
          bestCtrlParams.offsets[i] = orig;
        }
      }
    }
    if (!imp || Date.now() - tStart > budgetMs * 0.65) break;
  }

  // Polish la/sla/db/preDur/steerDur
  for (let dLa = -5; dLa <= 5; dLa++) {
    const la = Math.max(8, bestCtrlParams.lookAhead + dLa);
    for (const sla of [0, 0.02, 0.04, 0.06, 0.08]) {
      for (const db of [0.0005, 0.001, 0.002, 0.004, 0.006]) {
        const p = { ...bestCtrlParams, lookAhead: la, speedLa: sla, deadband: db };
        const r = fastSimController(env, p, false, bestCtrlRes.ok ? bestCtrlRes.ticks : 5400, true);
        evals++;
        if (isBetterRes(r, bestCtrlRes)) {
          bestCtrlRes = r;
          bestCtrlParams = { ...p, offsets: new Float64Array(bestCtrlParams.offsets) };
        }
      }
    }
  }
  for (let pd = Math.max(0, bestCtrlParams.preDur - 3); pd <= bestCtrlParams.preDur + 2; pd++) {
    for (let sd = Math.max(0, bestCtrlParams.steerDur - 6); sd <= bestCtrlParams.steerDur + 6; sd++) {
      const p = { ...bestCtrlParams, preDur: pd, steerDur: sd };
      const r = fastSimController(env, p, false, bestCtrlRes.ok ? bestCtrlRes.ticks : 5400, true);
      evals++;
      if (isBetterRes(r, bestCtrlRes)) {
        bestCtrlRes = r;
        bestCtrlParams = { ...p, offsets: new Float64Array(bestCtrlParams.offsets) };
      }
    }
  }

  const ctrlFinal = fastSimController(env, bestCtrlParams, true, 5600, true);
  let bestActions = v2Doc.actions.slice();
  let bestRes = v2Check;
  if (isBetterRes(ctrlFinal, bestRes)) {
    bestRes = ctrlFinal;
    bestActions = ctrlFinal.actions;
  }
  console.log(`[${sc.id}] Stage C 96-sec CD: best=${bestRes.ticks}t (ctrl=${ctrlFinal.ok ? ctrlFinal.ticks : "fail"}, v2=${v2Ticks}t) evals=${evals} elapsed=${((Date.now()-tStart)/1000).toFixed(1)}s`);

  // --- Stage D: Direct action-sequence segment-wise polish (smooth overshoot tie-break!) ---
  // D1: Replace any non-F launch ticks
  for (let pass = 0; pass < 3; pass++) {
    let imp = false;
    for (let i = 0; i < Math.min(12, bestActions.length); i++) {
      if (bestActions[i].includes("F")) continue;
      for (const rep of ["F", "FL", "FR"]) {
        const cand = bestActions.slice();
        cand[i] = rep;
        const r = fastSimActions(env, cand, bestRes.ticks, true);
        evals++;
        if (r.ok && isBetterRes(r, bestRes)) {
          bestRes = r;
          bestActions = cand.slice(0, r.ticks);
          imp = true;
          break;
        }
      }
    }
    if (!imp) break;
  }

  // D2: Random transition shift / pair flip / tick delete hill climb
  const rng = makeRng32(sc.seed ^ 0xa5a5f0f0);
  const dirs = ["F", "FL", "FR"];
  while (Date.now() - tStart < budgetMs) {
    const T = bestActions.length;
    const cand = bestActions.slice();
    const mode = rng();
    if (mode < 0.35) {
      const idx = 1 + Math.floor(rng() * (T - 10));
      const a0 = cand[idx - 1], a1 = cand[idx];
      if (a0 === a1) continue;
      const len = 1 + Math.floor(rng() * 3);
      if (rng() < 0.5) {
        for (let k = 0; k < len && idx - 1 - k >= 0; k++) cand[idx - 1 - k] = a1;
      } else {
        for (let k = 0; k < len && idx + k < T; k++) cand[idx + k] = a0;
      }
    } else if (mode < 0.72) {
      const t1 = Math.floor(rng() * (T - 25));
      const t2 = t1 + 1 + Math.floor(rng() * 20);
      const c1 = dirs[Math.floor(rng() * 3)];
      const c2 = dirs[Math.floor(rng() * 3)];
      if (cand[t1] === c1 && cand[t2] === c2) continue;
      cand[t1] = c1;
      cand[t2] = c2;
    } else {
      const t1 = Math.floor(rng() * (T - 20));
      cand.splice(t1, 1);
      cand.push("F");
    }
    const r = fastSimActions(env, cand, bestRes.ticks, true);
    evals++;
    if (r.ok && (r.ticks < bestRes.ticks || (r.ticks === bestRes.ticks && r.over > bestRes.over + 1e-6))) {
      const tickDrop = r.ticks < bestRes.ticks;
      bestRes = r;
      bestActions = cand.slice(0, r.ticks);
      if (tickDrop) console.log(`[${sc.id}] Stage D tick drop: ${bestRes.ticks}t (${bestRes.ticks - v2Ticks}t vs v2) evals=${evals}`);
    }
  }

  // --- Stage E: Full unmodified HeadlessWorld double-run verification ---
  const rep1 = replayActions(sc.mapId, sc.seed, sc.laps, bestActions);
  const rep2 = replayActions(sc.mapId, sc.seed, sc.laps, bestActions);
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
    actions: bestActions,
    final_score: rep1.finishTimeS,
    frames_or_moves: rep1.finishTicks,
    metric_label: "finish_time_s",
    higher_is_better: false,
    determinism_hash: rep1.determinismHash,
    actions_sha256: rep1.actionsSha256,
    agent_id: "tas_zero_col_v3",
    verified_at: new Date().toISOString().slice(0, 10),
    verified_double_run: verified,
    notes: `TAS v3 strict zero-collision shortest-path polish (solo elastic-band 480->48->96 sector CD, AI-aware launch dodge, action-seq shift/pair-flip/delete polish, launch=${bestCtrlParams.preAct}x${bestCtrlParams.preDur}+${bestCtrlParams.steerAct}x${bestCtrlParams.steerDur}, la=${bestCtrlParams.lookAhead}, speedLa=${bestCtrlParams.speedLa}, db=${bestCtrlParams.deadband}, ${evals} evals, delta_vs_v2=${deltaTicks}t/${deltaTimeS}s, collisions=${rep1.collisions}, off_track_ticks=${rep1.offTrackTicks}).`,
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
let outDir = "/tmp/ext_js_codex_3d_racing_v3/out";
let budgetMs = 75000;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--scenario") scenario = args[++i];
  else if (args[i] === "--v2-dir") v2Dir = args[++i];
  else if (args[i] === "--out-dir") outDir = args[++i];
  else if (args[i] === "--budget-ms") budgetMs = Number(args[++i]);
}
const targets = scenario ? SCENARIOS.filter((s) => s.id === scenario) : SCENARIOS;
if (targets.length === 0) throw new Error(`Unknown scenario: ${scenario}`);
for (const sc of targets) {
  solveScenario(sc, resolve(v2Dir, `${GAME_ID}_tas_${sc.id}_v2.json`), outDir, budgetMs);
}
