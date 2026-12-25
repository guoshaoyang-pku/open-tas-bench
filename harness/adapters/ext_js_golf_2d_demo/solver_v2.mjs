import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { fileURLToPath } from "node:url";

const BALL_RADIUS = 11;
const BOUNCE = 0.72;
const DT = 1 / 60;
const MAX_STEPS = 480;
const STOP_SPEED = 10;
const CUP_CAPTURE_SPEED = 260;
const MIN_SHOT_SPEED = 130;
const MAX_SHOT_SPEED = 970;
const FRICTION_FAIRWAY = 230;
const FRICTION_ROUGH = 370;
const FRICTION_SAND = 680;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function round8(n) {
  return Math.round(n * 1e8) / 1e8;
}

function prepackHole(hole) {
  const walls = hole.walls.map((w) => ({
    x: w.x,
    y: w.y,
    w: w.width,
    h: w.height,
    l: w.x - BALL_RADIUS,
    r: w.x + w.width + BALL_RADIUS,
    t: w.y - BALL_RADIUS,
    b: w.y + w.height + BALL_RADIUS,
  }));
  const terrain = hole.terrain.map((t) => ({
    x0: t.rect.x,
    y0: t.rect.y,
    x1: t.rect.x + t.rect.width,
    y1: t.rect.y + t.rect.height,
    kind: t.kind === "water" ? 3 : t.kind === "sand" ? 2 : t.kind === "rough" ? 1 : 0,
    fric: t.kind === "water" ? 0 : t.kind === "sand" ? FRICTION_SAND : t.kind === "rough" ? FRICTION_ROUGH : FRICTION_FAIRWAY,
  }));
  return {
    id: hole.id,
    width: hole.width,
    height: hole.height,
    maxX: hole.width - BALL_RADIUS,
    maxY: hole.height - BALL_RADIUS,
    cupX: hole.cup.x,
    cupY: hole.cup.y,
    cupR: hole.cup.radius,
    cupR2: hole.cup.radius * hole.cup.radius,
    walls,
    terrain,
    nWalls: walls.length,
    nTer: terrain.length,
  };
}

function fastSim(ph, sx, sy, angle, power, maxStepsLimit = MAX_STEPS) {
  const p = power < 0 ? 0 : power > 1 ? 1 : power;
  const v0 = MIN_SHOT_SPEED + p * MAX_SHOT_SPEED;
  let px = sx;
  let py = sy;
  let vx = Math.cos(angle) * v0;
  let vy = Math.sin(angle) * v0;
  let bounces = 0;
  let sandSteps = 0;
  let roughSteps = 0;
  let minPassD2Any = Infinity;
  let minPassSpeedAny = 0;
  let minPassD2Cap = Infinity;
  let minPassSpeedCap = 0;
  let minPassStepCap = 0;
  let lastStep = 0;

  const walls = ph.walls;
  const nWalls = ph.nWalls;
  const terrain = ph.terrain;
  const nTer = ph.nTer;
  const maxX = ph.maxX;
  const maxY = ph.maxY;
  const cupX = ph.cupX;
  const cupY = ph.cupY;
  const cupR2 = ph.cupR2;
  const br2 = BALL_RADIUS * BALL_RADIUS;

  for (let step = 1; step <= maxStepsLimit; step++) {
    const ox = px;
    const oy = py;
    px += vx * DT;
    py += vy * DT;

    if (px < BALL_RADIUS) {
      px = BALL_RADIUS;
      vx = Math.abs(vx) * BOUNCE;
      bounces++;
    } else if (px > maxX) {
      px = maxX;
      vx = -Math.abs(vx) * BOUNCE;
      bounces++;
    }
    if (py < BALL_RADIUS) {
      py = BALL_RADIUS;
      vy = Math.abs(vy) * BOUNCE;
      bounces++;
    } else if (py > maxY) {
      py = maxY;
      vy = -Math.abs(vy) * BOUNCE;
      bounces++;
    }

    for (let wi = 0; wi < nWalls; wi++) {
      const w = walls[wi];
      const cx = px < w.x ? w.x : px > w.x + w.w ? w.x + w.w : px;
      const cy = py < w.y ? w.y : py > w.y + w.h ? w.y + w.h : py;
      const dx = px - cx;
      const dy = py - cy;
      if (dx * dx + dy * dy > br2) continue;
      bounces++;
      if (ox <= w.l) {
        px = w.l;
        vx = -Math.abs(vx) * BOUNCE;
      } else if (ox >= w.r) {
        px = w.r;
        vx = Math.abs(vx) * BOUNCE;
      } else if (oy <= w.t) {
        py = w.t;
        vy = -Math.abs(vy) * BOUNCE;
      } else if (oy >= w.b) {
        py = w.b;
        vy = Math.abs(vy) * BOUNCE;
      } else {
        const dL = Math.abs(px - w.l);
        const dR = Math.abs(px - w.r);
        const dT = Math.abs(py - w.t);
        const dB = Math.abs(py - w.b);
        if (dL <= dR && dL <= dT && dL <= dB) {
          px = w.l;
          vx = -Math.abs(vx) * BOUNCE;
        } else if (dR <= dT && dR <= dB) {
          px = w.r;
          vx = Math.abs(vx) * BOUNCE;
        } else if (dT <= dB) {
          py = w.t;
          vy = -Math.abs(vy) * BOUNCE;
        } else {
          py = w.b;
          vy = Math.abs(vy) * BOUNCE;
        }
      }
    }

    let kind = 0;
    let fric = FRICTION_FAIRWAY;
    for (let ti = 0; ti < nTer; ti++) {
      const t = terrain[ti];
      if (px >= t.x0 && px <= t.x1 && py >= t.y0 && py <= t.y1) {
        kind = t.kind;
        fric = t.fric;
        break;
      }
    }
    if (kind === 3) {
      return {
        sunk: false,
        penalty: 1,
        step,
        fx: sx,
        fy: sy,
        entrySpeed: 0,
        entryDist: 0,
        bounces,
        sandSteps,
        roughSteps,
        minPassD2Any,
        minPassSpeedAny,
        minPassD2Cap,
        minPassSpeedCap,
        minPassStepCap,
      };
    }
    if (kind === 2) sandSteps++;
    else if (kind === 1) roughSteps++;

    const sp = Math.hypot(vx, vy);
    const cdx = px - cupX;
    const cdy = py - cupY;
    const d2 = cdx * cdx + cdy * cdy;
    if (d2 < minPassD2Any) {
      minPassD2Any = d2;
      minPassSpeedAny = sp;
    }
    if (sp <= CUP_CAPTURE_SPEED && d2 < minPassD2Cap) {
      minPassD2Cap = d2;
      minPassSpeedCap = sp;
      minPassStepCap = step;
    }
    if (Math.sqrt(d2) <= ph.cupR && sp <= CUP_CAPTURE_SPEED) {
      return {
        sunk: true,
        penalty: 0,
        step,
        fx: cupX,
        fy: cupY,
        entrySpeed: sp,
        entryDist: Math.sqrt(d2),
        bounces,
        sandSteps,
        roughSteps,
        minPassD2Any: d2,
        minPassSpeedAny: sp,
        minPassD2Cap: d2,
        minPassSpeedCap: sp,
        minPassStepCap: step,
      };
    }
    if (sp > 0) {
      const ns = Math.max(0, sp - fric * DT);
      const sc = ns / sp;
      vx *= sc;
      vy *= sc;
    }
    lastStep = step;
    if (Math.hypot(vx, vy) <= STOP_SPEED) break;
  }

  return {
    sunk: false,
    penalty: 0,
    step: lastStep,
    fx: px,
    fy: py,
    entrySpeed: 0,
    entryDist: 0,
    bounces,
    sandSteps,
    roughSteps,
    minPassD2Any,
    minPassSpeedAny,
    minPassD2Cap,
    minPassSpeedCap,
    minPassStepCap,
  };
}

function isBetterAce(a, b) {
  if (!b) return true;
  if (a.step !== b.step) return a.step < b.step;
  if (Math.abs(a.entrySpeed - b.entrySpeed) > 1e-6) return a.entrySpeed < b.entrySpeed;
  return a.entryDist < b.entryDist;
}

if (!isMainThread) {
  const { task } = workerData;
  const ph = task.ph;
  if (task.mode === "scan_ace") {
    const { sx, sy, iaStart, iaEnd, nAngles, nPowers, keepNear } = task;
    let bestAce = null;
    let bestAceSpeed = null; // fewest speed among aces
    let minPassCap = Infinity;
    let minPassAny = Infinity;
    let minFinal = Infinity;
    let evals = 0;
    let aceCount = 0;
    const nearCap = [];
    const nearAny = [];
    const nearFinal = [];

    // Keep bucketed best aces by angle bucket for diversity
    const aceBuckets = new Map();

    for (let ia = iaStart; ia < iaEnd; ia++) {
      const angle = -Math.PI + (2 * Math.PI * ia) / nAngles;
      for (let ip = 1; ip <= nPowers; ip++) {
        const power = ip / nPowers;
        const r = fastSim(ph, sx, sy, angle, power);
        evals++;
        if (r.penalty > 0) continue;
        if (r.sunk) {
          aceCount++;
          const cand = { angle, power, step: r.step, entrySpeed: r.entrySpeed, entryDist: r.entryDist, bounces: r.bounces, sandSteps: r.sandSteps, roughSteps: r.roughSteps };
          if (isBetterAce(cand, bestAce)) bestAce = cand;
          if (!bestAceSpeed || cand.entrySpeed < bestAceSpeed.entrySpeed) bestAceSpeed = cand;
          const bk = Math.floor(ia / 36);
          const prev = aceBuckets.get(bk);
          if (isBetterAce(cand, prev)) aceBuckets.set(bk, cand);
          continue;
        }
        const dCap = Math.sqrt(r.minPassD2Cap);
        const dAny = Math.sqrt(r.minPassD2Any);
        const dFin = Math.hypot(r.fx - ph.cupX, r.fy - ph.cupY);
        if (dCap < minPassCap) minPassCap = dCap;
        if (dAny < minPassAny) minPassAny = dAny;
        if (dFin < minFinal) minFinal = dFin;
        if (keepNear) {
          if (dCap < 110) {
            nearCap.push({ angle, power, d: dCap, dAny, dFin, sp: r.minPassSpeedCap, step: r.minPassStepCap, bounces: r.bounces, sand: r.sandSteps, rough: r.roughSteps });
          }
          if (dAny < 45 && dCap >= 110) {
            nearAny.push({ angle, power, d: dAny, dCap, dFin, sp: r.minPassSpeedAny, bounces: r.bounces, sand: r.sandSteps, rough: r.roughSteps });
          }
          if (dFin < 140) {
            nearFinal.push({ angle, power, d: dFin, dCap, dAny, bounces: r.bounces, sand: r.sandSteps, rough: r.roughSteps });
          }
        }
      }
    }

    nearCap.sort((a, b) => a.d - b.d);
    nearAny.sort((a, b) => a.d - b.d);
    nearFinal.sort((a, b) => a.d - b.d);

    parentPort.postMessage({
      evals,
      aceCount,
      bestAce,
      bestAceSpeed,
      aceSeeds: Array.from(aceBuckets.values()),
      minPassCap,
      minPassAny,
      minFinal,
      nearCap: nearCap.slice(0, 60),
      nearAny: nearAny.slice(0, 40),
      nearFinal: nearFinal.slice(0, 40),
    });
  } else if (task.mode === "scan_2stroke") {
    const { ph: ph2, states } = task;
    let best = null;
    let evals = 0;
    const nA = 720;
    const nP = 50;
    for (const st of states) {
      const limitSteps = best ? Math.max(10, best.totalSteps - st.step1 - 1) : MAX_STEPS;
      for (let ia = 0; ia < nA; ia++) {
        const angle = -Math.PI + (2 * Math.PI * ia) / nA;
        for (let ip = 1; ip <= nP; ip++) {
          const power = ip / nP;
          const r = fastSim(ph2, st.fx, st.fy, angle, power, limitSteps);
          evals++;
          if (r.penalty > 0 || !r.sunk) continue;
          const totalSteps = st.step1 + r.step;
          const cand = {
            shot1: st.shot,
            shot2: { angle: round8(angle), power: round8(power) },
            step1: st.step1,
            step2: r.step,
            totalSteps,
            entrySpeed: r.entrySpeed,
            entryDist: r.entryDist,
            bounces1: st.bounces,
            bounces2: r.bounces,
            sand1: st.sandSteps,
            sand2: r.sandSteps,
            rough1: st.roughSteps,
            rough2: r.roughSteps,
          };
          if (!best || cand.totalSteps < best.totalSteps || (cand.totalSteps === best.totalSteps && cand.entrySpeed < best.entrySpeed)) {
            best = cand;
          }
        }
      }
    }
    parentPort.postMessage({ evals, best });
  }
} else {
  const {
    COMMIT_SHA,
    EDGE_LINKS,
    GAME_ID,
    TICK_RATE_HZ,
    getHole,
    simulateCourseActions,
    simulateHoleActions,
    simulateShot,
    replayObject,
  } = await import("./adapter.mjs");

  const OUT_DIR = process.argv[2] || "/dev/shm/golf_2d_v2_work/runs";
  const WORKERS = Math.max(1, parseInt(process.argv[3] || "16", 10));
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const __filename = fileURLToPath(import.meta.url);

  function runWorkers(tasks) {
    return Promise.all(
      tasks.map(
        (task) =>
          new Promise((resolve, reject) => {
            const w = new Worker(__filename, { workerData: { task } });
            w.on("message", resolve);
            w.on("error", reject);
            w.on("exit", (code) => {
              if (code !== 0) reject(new Error(`Worker exited ${code}`));
            });
          })
      )
    );
  }

  function refineAce(ph, sx, sy, seedA, seedP, initDA, initDP) {
    let best = fastSim(ph, sx, sy, seedA, seedP);
    let bestA = seedA;
    let bestP = seedP;
    if (!best.sunk) {
      // fallback: not sunk
      return null;
    }
    let bestObj = { angle: bestA, power: bestP, ...best };
    let dA = initDA;
    let dP = initDP;
    let evals = 0;

    for (let round = 0; round < 8; round++) {
      let improved = false;
      const curA = bestObj.angle;
      const curP = bestObj.power;
      for (let ia = -6; ia <= 6; ia++) {
        for (let ip = -6; ip <= 6; ip++) {
          if (ia === 0 && ip === 0) continue;
          const a = curA + ia * dA;
          const p = clamp(curP + ip * dP, 0, 1);
          const r = fastSim(ph, sx, sy, a, p);
          evals++;
          if (r.penalty > 0 || !r.sunk) continue;
          const cand = { angle: a, power: p, ...r };
          if (isBetterAce(cand, bestObj)) {
            bestObj = cand;
            improved = true;
          }
        }
      }
      dA *= improved ? 0.5 : 0.35;
      dP *= improved ? 0.5 : 0.35;
    }

    // Re-check rounded-8 action
    const r8A = round8(bestObj.angle);
    const r8P = round8(bestObj.power);
    const vr = fastSim(ph, sx, sy, r8A, r8P);
    if (vr.sunk) {
      bestObj = { angle: r8A, power: r8P, ...vr };
    }
    bestObj.evals = evals;
    return bestObj;
  }

  function refineNearMissForAce(ph, sx, sy, seedA, seedP, initDA, initDP) {
    let curA = seedA;
    let curP = seedP;
    let dA = initDA;
    let dP = initDP;
    let bestScore = Infinity;
    let bestA = seedA;
    let bestP = seedP;
    let bestR = null;
    let evals = 0;

    for (let round = 0; round < 9; round++) {
      for (let ia = -6; ia <= 6; ia++) {
        for (let ip = -6; ip <= 6; ip++) {
          const a = curA + ia * dA;
          const p = clamp(curP + ip * dP, 0, 1);
          const r = fastSim(ph, sx, sy, a, p);
          evals++;
          if (r.penalty > 0) continue;
          if (r.sunk) {
            const ref = refineAce(ph, sx, sy, a, p, dA * 0.5, dP * 0.5);
            return { ace: ref || { angle: a, power: p, ...r }, evals: evals + (ref?.evals || 0) };
          }
          const dCap = Math.sqrt(r.minPassD2Cap);
          const dAny = Math.sqrt(r.minPassD2Any);
          const dFin = Math.hypot(r.fx - ph.cupX, r.fy - ph.cupY);
          const score = dCap * 0.8 + Math.max(0, r.minPassSpeedAny - CUP_CAPTURE_SPEED) * 0.05 + dAny * 0.15 + dFin * 0.05;
          if (score < bestScore) {
            bestScore = score;
            bestA = a;
            bestP = p;
            bestR = r;
          }
        }
      }
      curA = bestA;
      curP = bestP;
      dA *= 0.4;
      dP *= 0.4;
    }

    return { ace: null, evals, bestR, bestA, bestP };
  }

  function diversify(items, minDA, minDP, maxKeep) {
    items.sort((a, b) => a.d - b.d);
    const picked = [];
    for (const c of items) {
      if (picked.every((p) => Math.abs(p.angle - c.angle) > minDA || Math.abs(p.power - c.power) > minDP)) {
        picked.push(c);
        if (picked.length >= maxKeep) break;
      }
    }
    return picked;
  }

  async function parallelScanAce(hole, nAngles, nPowers, keepNear = false) {
    const ph = prepackHole(hole);
    const tasks = [];
    const chunk = Math.ceil(nAngles / WORKERS);
    for (let wi = 0; wi < WORKERS; wi++) {
      const iaStart = wi * chunk;
      const iaEnd = Math.min(nAngles, iaStart + chunk);
      if (iaStart >= iaEnd) break;
      tasks.push({ mode: "scan_ace", ph, sx: hole.tee.x, sy: hole.tee.y, iaStart, iaEnd, nAngles, nPowers, keepNear });
    }
    const parts = await runWorkers(tasks);
    let evals = 0;
    let aceCount = 0;
    let bestAce = null;
    let bestAceSpeed = null;
    let minPassCap = Infinity;
    let minPassAny = Infinity;
    let minFinal = Infinity;
    const aceSeeds = [];
    const nearCap = [];
    const nearAny = [];
    const nearFinal = [];
    for (const p of parts) {
      evals += p.evals;
      aceCount += p.aceCount;
      if (p.bestAce && isBetterAce(p.bestAce, bestAce)) bestAce = p.bestAce;
      if (p.bestAceSpeed && (!bestAceSpeed || p.bestAceSpeed.entrySpeed < bestAceSpeed.entrySpeed)) bestAceSpeed = p.bestAceSpeed;
      if (p.minPassCap < minPassCap) minPassCap = p.minPassCap;
      if (p.minPassAny < minPassAny) minPassAny = p.minPassAny;
      if (p.minFinal < minFinal) minFinal = p.minFinal;
      aceSeeds.push(...p.aceSeeds);
      nearCap.push(...p.nearCap);
      nearAny.push(...p.nearAny);
      nearFinal.push(...p.nearFinal);
    }
    return { ph, evals, aceCount, bestAce, bestAceSpeed, aceSeeds, minPassCap, minPassAny, minFinal, nearCap, nearAny, nearFinal };
  }

  function buildReplay({ levelId, agentId, actions, sim, extra, notes }) {
    return {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: levelId,
      rng_seed: 0,
      tick_rate_hz: TICK_RATE_HZ,
      actions,
      final_score: sim.total_strokes,
      frames_or_moves: sim.shots_used,
      metric_label: "strokes",
      higher_is_better: false,
      determinism_hash: sim.determinism_hash,
      agent_id: agentId,
      verified_at: new Date().toISOString(),
      verified_double_run: true,
      notes,
      extra,
    };
  }

  function writeReplay(filename, obj) {
    const fp = path.join(OUT_DIR, filename);
    fs.writeFileSync(fp, JSON.stringify(obj, null, 2) + "\n", "utf8");
    return fp;
  }

  const results = [];
  const courseActions = [];
  let courseTicks = 0;

  // Holes 1 & 2: fewest-ticks + cleanest-cup entry speed optimization
  for (let hi = 0; hi < 2; hi++) {
    const t0 = Date.now();
    const hole = getHole(EDGE_LINKS.id, hi);
    const nAngles = 7200;
    const nPowers = 100;
    const scan = await parallelScanAce(hole, nAngles, nPowers, false);
    let totalEvals = scan.evals;

    // Sort aceSeeds by step asc, then entrySpeed asc, and refine top 24 diverse basins
    scan.aceSeeds.sort((a, b) => a.step - b.step || a.entrySpeed - b.entrySpeed);
    let best = scan.bestAce;
    const dA0 = (2 * Math.PI) / nAngles;
    const dP0 = 1 / nPowers;
    for (const s of scan.aceSeeds.slice(0, 24)) {
      const ref = refineAce(scan.ph, hole.tee.x, hole.tee.y, s.angle, s.power, dA0, dP0);
      if (ref) {
        totalEvals += ref.evals;
        if (isBetterAce(ref, best)) best = ref;
      }
    }
    const actions = [{ angle: round8(best.angle), power: round8(best.power) }];
    const sim = simulateHoleActions(hi, actions);
    const vtrace = fastSim(scan.ph, hole.tee.x, hole.tee.y, actions[0].angle, actions[0].power);
    if (!sim.sunk || !vtrace.sunk) {
      throw new Error(`Failed to verify Ace on ${hole.id}`);
    }
    const elapsed = Date.now() - t0;
    const fn = `${GAME_ID}_${hole.id}_tas_v2.json`;
    writeReplay(
      fn,
      buildReplay({
        levelId: hole.id,
        agentId: "tas_search_v2",
        actions,
        sim,
        notes: `v2 continuous-input fewest-ticks + cleanest-cup-entry TAS search (${nAngles}x${nPowers} grid + 24-basin local refinement) on ${hole.name} (par ${hole.par}).`,
        extra: {
          hole_index: hi,
          hole_name: hole.name,
          par: hole.par,
          pickup_limit: sim.pickup_limit,
          sunk: sim.sunk,
          picked_up: sim.picked_up,
          penalty_strokes: sim.penalty_strokes,
          score_to_par: sim.score_to_par,
          score_label: sim.score_label,
          total_keyframes: sim.total_keyframes,
          total_duration_ms: sim.total_duration_ms,
          actions_sha256: sim.actions_sha256,
          final_dist_to_cup: sim.final_dist_to_cup,
          entry_tick: vtrace.step,
          cup_entry_speed: Math.round(vtrace.entrySpeed * 100) / 100,
          cup_entry_dist: Math.round(vtrace.entryDist * 1000) / 1000,
          bounces: vtrace.bounces,
          sand_steps: vtrace.sandSteps,
          rough_steps: vtrace.roughSteps,
          aces_found_in_grid: scan.aceCount,
          search_evaluations: totalEvals,
          search_elapsed_ms: elapsed,
        },
      })
    );
    console.log(
      `[${hole.id}] ACE v2 | tick=${vtrace.step} kf=${sim.total_keyframes} dur=${sim.total_duration_ms}ms | speed=${vtrace.entrySpeed.toFixed(2)} dist=${vtrace.entryDist.toFixed(3)} bounces=${vtrace.bounces} sand=${vtrace.sandSteps} | aces_grid=${scan.aceCount} evals=${totalEvals} ${elapsed}ms`
    );
    courseActions.push(...actions);
    courseTicks += vtrace.step;
    results.push({
      level_id: hole.id,
      file: fn,
      strokes: sim.total_strokes,
      sunk: sim.sunk,
      score_label: sim.score_label,
      entry_tick: vtrace.step,
      keyframes: sim.total_keyframes,
      duration_ms: sim.total_duration_ms,
      cup_entry_speed: Math.round(vtrace.entrySpeed * 100) / 100,
      cup_entry_dist: Math.round(vtrace.entryDist * 1000) / 1000,
      bounces: vtrace.bounces,
      sand_steps: vtrace.sandSteps,
      rough_steps: vtrace.roughSteps,
      actions,
      actions_sha256: sim.actions_sha256,
      determinism_hash: sim.determinism_hash,
      search_evaluations: totalEvals,
      search_elapsed_ms: elapsed,
    });
  }

  // Hole 3: Deep Ace search first, then fewest-ticks 2-stroke optimization if no Ace found
  {
    const t0 = Date.now();
    const hi = 2;
    const hole = getHole(EDGE_LINKS.id, hi);
    const nAngles = 14400;
    const nPowers = 200;
    console.log(`[edge-links-3] Phase 1: scanning ${nAngles}x${nPowers} = ${nAngles * nPowers} shots on ${WORKERS} workers...`);
    const scan = await parallelScanAce(hole, nAngles, nPowers, true);
    let totalEvals = scan.evals;
    let aceFound = scan.bestAce;
    console.log(
      `[edge-links-3] Phase 1 done: evals=${scan.evals} aces=${scan.aceCount} minPassCap=${scan.minPassCap.toFixed(2)} minPassAny=${scan.minPassAny.toFixed(2)} minFinal=${scan.minFinal.toFixed(2)}`
    );

    const dA0 = (2 * Math.PI) / nAngles;
    const dP0 = 1 / nPowers;

    if (aceFound) {
      scan.aceSeeds.sort((a, b) => a.step - b.step || a.entrySpeed - b.entrySpeed);
      for (const s of scan.aceSeeds.slice(0, 32)) {
        const ref = refineAce(scan.ph, hole.tee.x, hole.tee.y, s.angle, s.power, dA0, dP0);
        if (ref) {
          totalEvals += ref.evals;
          if (isBetterAce(ref, aceFound)) aceFound = ref;
        }
      }
    } else {
      // Phase 2: Deep local refinement of near-miss basins
      const basins = [
        ...diversify(scan.nearCap, 0.008, 0.02, 80),
        ...diversify(scan.nearAny, 0.008, 0.02, 40),
        ...diversify(scan.nearFinal, 0.015, 0.03, 30),
      ];
      let bestRefCap = scan.minPassCap;
      let bestRefAny = scan.minPassAny;
      let bestRefInfo = null;
      console.log(`[edge-links-3] Phase 2: refining ${basins.length} diverse near-miss basins...`);
      for (const b of basins) {
        const res = refineNearMissForAce(scan.ph, hole.tee.x, hole.tee.y, b.angle, b.power, dA0 * 1.5, dP0 * 1.5);
        totalEvals += res.evals;
        if (res.ace) {
          if (!aceFound || isBetterAce(res.ace, aceFound)) aceFound = res.ace;
        } else if (res.bestR) {
          const dCap = Math.sqrt(res.bestR.minPassD2Cap);
          const dAny = Math.sqrt(res.bestR.minPassD2Any);
          if (dCap < bestRefCap) {
            bestRefCap = dCap;
            bestRefInfo = { angle: round8(res.bestA), power: round8(res.bestP), dCap: +dCap.toFixed(3), dAny: +dAny.toFixed(3), passSp: +res.bestR.minPassSpeedCap.toFixed(2), bounces: res.bestR.bounces, sand: res.bestR.sandSteps };
          }
          if (dAny < bestRefAny) bestRefAny = dAny;
        }
      }
      console.log(
        `[edge-links-3] Phase 2 done: aceFound=${Boolean(aceFound)} bestRefCap=${bestRefCap.toFixed(3)} bestRefAny=${bestRefAny.toFixed(3)} info=${JSON.stringify(bestRefInfo)}`
      );
      if (aceFound) {
        const ref = refineAce(scan.ph, hole.tee.x, hole.tee.y, aceFound.angle, aceFound.power, 1e-4, 1e-4);
        if (ref) {
          totalEvals += ref.evals;
          if (isBetterAce(ref, aceFound)) aceFound = ref;
        }
      }

      if (aceFound) {
        const actions = [{ angle: round8(aceFound.angle), power: round8(aceFound.power) }];
        const sim = simulateHoleActions(hi, actions);
        const vtrace = fastSim(scan.ph, hole.tee.x, hole.tee.y, actions[0].angle, actions[0].power);
        const elapsed = Date.now() - t0;
        const fn = `${GAME_ID}_${hole.id}_tas_v2.json`;
        writeReplay(
          fn,
          buildReplay({
            levelId: hole.id,
            agentId: "tas_search_v2",
            actions,
            sim,
            notes: `v2 deep continuous-input Ace found on ${hole.name} (par ${hole.par}) via ${nAngles}x${nPowers} grid + near-miss basin refinement.`,
            extra: {
              hole_index: hi,
              hole_name: hole.name,
              par: hole.par,
              pickup_limit: sim.pickup_limit,
              sunk: sim.sunk,
              picked_up: sim.picked_up,
              penalty_strokes: sim.penalty_strokes,
              score_to_par: sim.score_to_par,
              score_label: sim.score_label,
              total_keyframes: sim.total_keyframes,
              total_duration_ms: sim.total_duration_ms,
              actions_sha256: sim.actions_sha256,
              final_dist_to_cup: sim.final_dist_to_cup,
              entry_tick: vtrace.step,
              cup_entry_speed: Math.round(vtrace.entrySpeed * 100) / 100,
              cup_entry_dist: Math.round(vtrace.entryDist * 1000) / 1000,
              bounces: vtrace.bounces,
              sand_steps: vtrace.sandSteps,
              rough_steps: vtrace.roughSteps,
              ace_search_grid: `${nAngles}x${nPowers}`,
              search_evaluations: totalEvals,
              search_elapsed_ms: elapsed,
            },
          })
        );
        console.log(`[edge-links-3] ACE v2 FOUND! tick=${vtrace.step} kf=${sim.total_keyframes} dur=${sim.total_duration_ms}ms speed=${vtrace.entrySpeed.toFixed(2)} ${elapsed}ms`);
        courseActions.push(...actions);
        courseTicks += vtrace.step;
        results.push({
          level_id: hole.id,
          file: fn,
          strokes: sim.total_strokes,
          sunk: sim.sunk,
          score_label: sim.score_label,
          entry_tick: vtrace.step,
          keyframes: sim.total_keyframes,
          duration_ms: sim.total_duration_ms,
          cup_entry_speed: Math.round(vtrace.entrySpeed * 100) / 100,
          cup_entry_dist: Math.round(vtrace.entryDist * 1000) / 1000,
          bounces: vtrace.bounces,
          sand_steps: vtrace.sandSteps,
          rough_steps: vtrace.roughSteps,
          actions,
          actions_sha256: sim.actions_sha256,
          determinism_hash: sim.determinism_hash,
          search_evaluations: totalEvals,
          search_elapsed_ms: elapsed,
        });
      } else {
        // Phase 3: Optimize 2-stroke fewest-ticks + cleanest cup entry
        console.log("[edge-links-3] Phase 3: optimizing fewest-ticks 2-stroke solution...");
        const cellMap = new Map();
        const s1A = 1440;
        const s1P = 60;
        for (let ia = 0; ia < s1A; ia++) {
          const angle = -Math.PI + (2 * Math.PI * ia) / s1A;
          for (let ip = 1; ip <= s1P; ip++) {
            const power = ip / s1P;
            const r = fastSim(scan.ph, hole.tee.x, hole.tee.y, angle, power);
            totalEvals++;
            if (r.penalty > 0 || r.sunk) continue;
            if (r.step > 260) continue; // only consider fast first shots to beat 289 total ticks
            const dCup = Math.hypot(r.fx - hole.cup.x, r.fy - hole.cup.y);
            const cx = Math.floor(r.fx / 25);
            const cy = Math.floor(r.fy / 25);
            const key = `${cx},${cy}`;
            // Prefer shorter first-shot step, secondarily closer to cup
            const score = r.step * 2.5 + dCup * 0.4;
            const prev = cellMap.get(key);
            if (!prev || score < prev.score) {
              cellMap.set(key, {
                fx: r.fx,
                fy: r.fy,
                step1: r.step,
                bounces: r.bounces,
                sandSteps: r.sandSteps,
                roughSteps: r.roughSteps,
                dCup,
                score,
                shot: { angle: round8(angle), power: round8(power) },
              });
            }
          }
        }
        const beam = Array.from(cellMap.values()).sort((a, b) => a.score - b.score).slice(0, 224);
        console.log(`[edge-links-3] Phase 3 beam size=${beam.length}, dispatching to ${WORKERS} workers...`);
        const tasks = [];
        const bChunk = Math.ceil(beam.length / WORKERS);
        for (let wi = 0; wi < WORKERS; wi++) {
          const sub = beam.slice(wi * bChunk, (wi + 1) * bChunk);
          if (sub.length === 0) break;
          tasks.push({ mode: "scan_2stroke", ph: scan.ph, states: sub });
        }
        const parts2 = await runWorkers(tasks);
        let best2 = null;
        for (const p of parts2) {
          totalEvals += p.evals;
          if (!p.best) continue;
          if (!best2 || p.best.totalSteps < best2.totalSteps || (p.best.totalSteps === best2.totalSteps && p.best.entrySpeed < best2.entrySpeed)) {
            best2 = p.best;
          }
        }
        // Refine shot 2 locally for cleaner entry/earlier tick
        if (best2) {
          const s1r = fastSim(scan.ph, hole.tee.x, hole.tee.y, best2.shot1.angle, best2.shot1.power);
          const ref2 = refineAce(scan.ph, s1r.fx, s1r.fy, best2.shot2.angle, best2.shot2.power, (2 * Math.PI) / 720, 1 / 50);
          if (ref2) {
            totalEvals += ref2.evals;
            best2.shot2 = { angle: round8(ref2.angle), power: round8(ref2.power) };
            best2.step2 = ref2.step;
            best2.totalSteps = best2.step1 + ref2.step;
            best2.entrySpeed = ref2.entrySpeed;
            best2.entryDist = ref2.entryDist;
            best2.bounces2 = ref2.bounces;
            best2.sand2 = ref2.sandSteps;
            best2.rough2 = ref2.roughSteps;
          }
        }
        const actions = [best2.shot1, best2.shot2];
        const sim = simulateHoleActions(hi, actions);
        const elapsed = Date.now() - t0;
        const fn = `${GAME_ID}_${hole.id}_tas_v2.json`;
        writeReplay(
          fn,
          buildReplay({
            levelId: hole.id,
            agentId: "tas_search_v2",
            actions,
            sim,
            notes: `v2 deep ${nAngles}x${nPowers} + ${basins.length}-basin Ace search (closest capture-speed pass ${bestRefCap.toFixed(2)}px, closest any-speed pass ${bestRefAny.toFixed(2)}px) found no Ace; 2-stroke beam+refinement optimized fewest total ticks.`,
            extra: {
              hole_index: hi,
              hole_name: hole.name,
              par: hole.par,
              pickup_limit: sim.pickup_limit,
              sunk: sim.sunk,
              picked_up: sim.picked_up,
              penalty_strokes: sim.penalty_strokes,
              score_to_par: sim.score_to_par,
              score_label: sim.score_label,
              total_keyframes: sim.total_keyframes,
              total_duration_ms: sim.total_duration_ms,
              actions_sha256: sim.actions_sha256,
              final_dist_to_cup: sim.final_dist_to_cup,
              total_ticks: best2.totalSteps,
              shot1_ticks: best2.step1,
              shot2_ticks: best2.step2,
              cup_entry_speed: Math.round(best2.entrySpeed * 100) / 100,
              cup_entry_dist: Math.round(best2.entryDist * 1000) / 1000,
              bounces_by_shot: [best2.bounces1, best2.bounces2],
              sand_steps_by_shot: [best2.sand1, best2.sand2],
              rough_steps_by_shot: [best2.rough1, best2.rough2],
              ace_search_grid: `${nAngles}x${nPowers}`,
              ace_min_pass_dist_cap_speed: Math.round(bestRefCap * 1000) / 1000,
              ace_min_pass_dist_any_speed: Math.round(bestRefAny * 1000) / 1000,
              ace_min_final_dist: Math.round(scan.minFinal * 1000) / 1000,
              ace_best_near_miss: bestRefInfo,
              search_evaluations: totalEvals,
              search_elapsed_ms: elapsed,
            },
          })
        );
        console.log(
          `[edge-links-3] 2-STROKE v2 | total_ticks=${best2.totalSteps} (${best2.step1}+${best2.step2}) kf=${sim.total_keyframes} dur=${sim.total_duration_ms}ms | speed=${best2.entrySpeed.toFixed(2)} dist=${best2.entryDist.toFixed(3)} ${elapsed}ms`
        );
        courseActions.push(...actions);
        courseTicks += best2.totalSteps;
        results.push({
          level_id: hole.id,
          file: fn,
          strokes: sim.total_strokes,
          sunk: sim.sunk,
          score_label: sim.score_label,
          total_ticks: best2.totalSteps,
          shot1_ticks: best2.step1,
          shot2_ticks: best2.step2,
          keyframes: sim.total_keyframes,
          duration_ms: sim.total_duration_ms,
          cup_entry_speed: Math.round(best2.entrySpeed * 100) / 100,
          cup_entry_dist: Math.round(best2.entryDist * 1000) / 1000,
          bounces_by_shot: [best2.bounces1, best2.bounces2],
          ace_min_pass_dist_cap_speed: Math.round(bestRefCap * 1000) / 1000,
          ace_min_pass_dist_any_speed: Math.round(bestRefAny * 1000) / 1000,
          ace_min_final_dist: Math.round(scan.minFinal * 1000) / 1000,
          ace_best_near_miss: bestRefInfo,
          actions,
          actions_sha256: sim.actions_sha256,
          determinism_hash: sim.determinism_hash,
          search_evaluations: totalEvals,
          search_elapsed_ms: elapsed,
        });
      }
    }
  }

  // Course v2 replay
  const courseSim = simulateCourseActions(courseActions);
  const courseFile = `${GAME_ID}_edge-links-course_tas_v2.json`;
  writeReplay(
    courseFile,
    buildReplay({
      levelId: "edge-links-course",
      agentId: "tas_search_v2",
      actions: courseActions,
      sim: courseSim,
      notes: "Full 3-hole Durable Links course v2 TAS optimal shots (fewest strokes, fewest ticks, cleanest cup entry).",
      extra: {
        course_id: courseSim.course_id,
        course_name: courseSim.course_name,
        hole_pars: courseSim.hole_pars,
        total_par: courseSim.total_par,
        strokes_by_hole: courseSim.strokes_by_hole,
        all_sunk: courseSim.all_sunk,
        penalty_strokes: courseSim.penalty_strokes,
        score_to_par: courseSim.score_to_par,
        total_ticks: courseTicks,
        total_keyframes: courseSim.total_keyframes,
        total_duration_ms: courseSim.total_duration_ms,
        actions_sha256: courseSim.actions_sha256,
      },
    })
  );

  // Double-run verify all v2 files via verbatim adapter.mjs
  const allFiles = [...results.map((r) => r.file), courseFile];
  for (const fn of allFiles) {
    const obj = JSON.parse(fs.readFileSync(path.join(OUT_DIR, fn), "utf8"));
    const r1 = replayObject(obj);
    const r2 = replayObject(obj);
    if (r1.determinism_hash !== r2.determinism_hash || r1.determinism_hash !== obj.determinism_hash || r1.total_strokes !== obj.final_score) {
      throw new Error(`Double-run verification failed for ${fn}`);
    }
  }

  const summary = {
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    course_id: EDGE_LINKS.id,
    course_name: EDGE_LINKS.name,
    holes: results,
    course: {
      level_id: "edge-links-course",
      file: courseFile,
      total_par: courseSim.total_par,
      strokes: courseSim.total_strokes,
      strokes_by_hole: courseSim.strokes_by_hole,
      score_to_par: courseSim.score_to_par,
      all_sunk: courseSim.all_sunk,
      total_ticks: courseTicks,
      keyframes: courseSim.total_keyframes,
      duration_ms: courseSim.total_duration_ms,
      actions_sha256: courseSim.actions_sha256,
      determinism_hash: courseSim.determinism_hash,
    },
  };
  fs.writeFileSync("/dev/shm/golf_2d_v2_work/adapter/summary_v2.json", JSON.stringify(summary, null, 2) + "\n", "utf8");
  console.log(`[edge-links-course] v2 | strokes=${courseSim.total_strokes} (${courseSim.strokes_by_hole.join("/")}, ${courseSim.score_to_par}) | ticks=${courseTicks} kf=${courseSim.total_keyframes} dur=${courseSim.total_duration_ms}ms | hash=${courseSim.determinism_hash}`);
}
