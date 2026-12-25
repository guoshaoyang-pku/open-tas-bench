import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { performance } from "node:perf_hooks";
import { createWorld, slope } from "./core/pinertia.min.js";
import {
  COMMIT_SHA,
  GAME_ID,
  TICK_RATE_HZ,
  makePrng,
  buildTinyTableSolids,
  replayTinyTable,
} from "./adapter.mjs";

const MAX_STEPS = 240 * 45; // 10,800 steps
const OUT_DIR = "/dev/shm/pinertia_v2_work/runs";

// Fast evaluation without SHA-256 hashing
function fastEval(seed, actions, maxSteps = MAX_STEPS) {
  const world = createWorld();
  world.gravity = slope(6.5);
  for (const solid of buildTinyTableSolids()) world.put(solid);

  const start = { at: [220, 80, 13.5] };
  const ball = world.add(start);
  const prng = makePrng(seed);
  const launch = () => world.push(ball, [0, 1.78 + prng() * 0.4, 0]);

  let score = 0;
  let ballsLeft = 3;
  let bumperHits = 0;
  let maxStep = 0;
  let actionIdx = 0;
  const sorted = [...actions].sort((a, b) => a.step - b.step || a.id.localeCompare(b.id));

  launch();
  for (let step = 0; step < maxSteps && ballsLeft > 0; step++) {
    while (actionIdx < sorted.length && sorted[actionIdx].step === step) {
      const a = sorted[actionIdx++];
      world.power(a.id, Boolean(a.on));
    }
    world.step();
    maxStep = step + 1;
    for (const { solid } of world.hits) {
      if (solid.startsWith("bumper")) {
        score += 100;
        bumperHits++;
      }
    }
    for (const { what, solid } of world.crossings) {
      if (what === "enter" && solid === "drain") {
        ballsLeft--;
        world.place(ball, start);
        world.power("left", false);
        world.power("right", false);
        if (ballsLeft > 0) launch();
      }
    }
  }
  return { score, bumper_hits: bumperHits, balls_left: ballsLeft, frames_or_moves: maxStep };
}

function runRichPolicy(seed, p) {
  const world = createWorld();
  world.gravity = slope(6.5);
  for (const solid of buildTinyTableSolids()) world.put(solid);

  const start = { at: [220, 80, 13.5] };
  const ball = world.add(start);
  const prng = makePrng(seed);
  const launch = () => world.push(ball, [0, 1.78 + prng() * 0.4, 0]);

  let score = 0;
  let ballsLeft = 3;
  let leftDown = false, rightDown = false;
  let leftReleaseAt = -1, rightReleaseAt = -1;
  let leftNextAt = 0, rightNextAt = 0;
  let pendingLeft = -1, pendingRight = -1;
  const actions = [];

  launch();
  for (let step = 0; step < MAX_STEPS && ballsLeft > 0; step++) {
    const b = world.balls[0];
    if (b && b.x < 195 && b.y > 65) {
      if (b.y < p.yL && b.vy < p.vyL && b.x >= p.xLMin && b.x <= p.xLMax && pendingLeft < 0 && !leftDown && step >= leftNextAt) {
        const d = Math.max(0, Math.round(p.dL + (b.y - 180) * p.dyL + b.vy * p.dvyL));
        pendingLeft = step + d;
      }
      if (b.y < p.yR && b.vy < p.vyR && b.x >= p.xRMin && b.x <= p.xRMax && pendingRight < 0 && !rightDown && step >= rightNextAt) {
        const d = Math.max(0, Math.round(p.dR + (b.y - 180) * p.dyR + b.vy * p.dvyR));
        pendingRight = step + d;
      }
    }
    if (pendingLeft === step) {
      pendingLeft = -1;
      leftDown = true;
      leftReleaseAt = step + p.holdL;
      leftNextAt = leftReleaseAt + p.cdL;
      world.power("left", true);
      actions.push({ step, id: "left", on: true });
    }
    if (pendingRight === step) {
      pendingRight = -1;
      rightDown = true;
      rightReleaseAt = step + p.holdR;
      rightNextAt = rightReleaseAt + p.cdR;
      world.power("right", true);
      actions.push({ step, id: "right", on: true });
    }
    if (leftDown && step >= leftReleaseAt) {
      leftDown = false;
      world.power("left", false);
      actions.push({ step, id: "left", on: false });
    }
    if (rightDown && step >= rightReleaseAt) {
      rightDown = false;
      world.power("right", false);
      actions.push({ step, id: "right", on: false });
    }
    world.step();
    for (const { solid } of world.hits) {
      if (solid.startsWith("bumper")) score += 100;
    }
    for (const { what, solid } of world.crossings) {
      if (what === "enter" && solid === "drain") {
        ballsLeft--;
        leftDown = false; rightDown = false;
        pendingLeft = -1; pendingRight = -1;
        leftNextAt = step + 1; rightNextAt = step + 1;
        world.place(ball, start);
        world.power("left", false);
        world.power("right", false);
        if (ballsLeft > 0) launch();
      }
    }
  }
  return { score, balls_left: ballsLeft, actions };
}

function samplePolicy(rng) {
  const sym = rng() < 0.65;
  const yL = 135 + Math.floor(rng() * 145);
  const yR = sym ? yL : 135 + Math.floor(rng() * 145);
  const vyL = -0.02 - rng() * 0.35;
  const vyR = sym ? vyL : -0.02 - rng() * 0.35;
  const xSpan = Math.floor(rng() * 80);
  const dL = Math.floor(rng() * 35);
  const dR = sym ? dL : Math.floor(rng() * 35);
  const holdL = 8 + Math.floor(rng() * 65);
  const holdR = sym ? holdL : 8 + Math.floor(rng() * 65);
  const cdL = 8 + Math.floor(rng() * 45);
  const cdR = sym ? cdL : 8 + Math.floor(rng() * 45);
  return {
    yL, yR, vyL, vyR,
    xLMin: -175, xLMax: 5 + xSpan,
    xRMin: -5 - xSpan, xRMax: 175,
    dL, dR,
    dyL: rng() < 0.5 ? 0 : (rng() - 0.5) * 0.4,
    dyR: rng() < 0.5 ? 0 : (rng() - 0.5) * 0.4,
    dvyL: rng() < 0.5 ? 0 : (rng() - 0.5) * 18,
    dvyR: rng() < 0.5 ? 0 : (rng() - 0.5) * 18,
    holdL, holdR, cdL, cdR,
  };
}

function actionsToPulses(actions) {
  const open = new Map();
  const pulses = [];
  const sorted = [...actions].sort((a, b) => a.step - b.step || a.id.localeCompare(b.id));
  for (const a of sorted) {
    if (a.on) open.set(a.id, a.step);
    else if (open.has(a.id)) {
      const start = open.get(a.id);
      if (a.step > start) pulses.push({ id: a.id, start, end: a.step });
      open.delete(a.id);
    }
  }
  for (const [id, start] of open.entries()) {
    pulses.push({ id, start, end: Math.min(start + 24, MAX_STEPS - 1) });
  }
  return pulses.sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
}

function pulsesToActions(pulses) {
  const out = [];
  for (const p of pulses) {
    if (p.start >= 0 && p.start < MAX_STEPS) {
      out.push({ step: p.start, id: p.id, on: true });
      if (p.end > p.start && p.end < MAX_STEPS) out.push({ step: p.end, id: p.id, on: false });
    }
  }
  return out.sort((a, b) => a.step - b.step || a.id.localeCompare(b.id));
}

// Roll forward from step 0 following prefixActions up to next approach step (or MAX_STEPS)
function findNextApproach(seed, prefixActions, minStep = 0) {
  const world = createWorld();
  world.gravity = slope(6.5);
  for (const solid of buildTinyTableSolids()) world.put(solid);
  const start = { at: [220, 80, 13.5] };
  const ball = world.add(start);
  const prng = makePrng(seed);
  const launch = () => world.push(ball, [0, 1.78 + prng() * 0.4, 0]);

  let score = 0, ballsLeft = 3, actionIdx = 0;
  const sorted = [...prefixActions].sort((a, b) => a.step - b.step || a.id.localeCompare(b.id));

  launch();
  for (let step = 0; step < MAX_STEPS && ballsLeft > 0; step++) {
    while (actionIdx < sorted.length && sorted[actionIdx].step === step) {
      const a = sorted[actionIdx++];
      world.power(a.id, Boolean(a.on));
    }
    world.step();
    for (const { solid } of world.hits) if (solid.startsWith("bumper")) score += 100;
    for (const { what, solid } of world.crossings) {
      if (what === "enter" && solid === "drain") {
        ballsLeft--;
        world.place(ball, start);
        world.power("left", false);
        world.power("right", false);
        if (ballsLeft > 0) launch();
      }
    }
    const b = world.balls[0];
    if (step >= minStep && b && b.x < 195 && b.y < 245 && b.y > 70 && b.vy < -0.05) {
      return { done: false, step, score, ballsLeft, x: b.x, y: b.y, vx: b.vx, vy: b.vy };
    }
  }
  return { done: true, step: MAX_STEPS, score, ballsLeft };
}

// Simulate a prefix + candidate shot(s) until next approach or end
function evalShot(seed, prefixActions, shotActions, minNextStep) {
  const actions = [...prefixActions, ...shotActions].sort((a, b) => a.step - b.step || a.id.localeCompare(b.id));
  const world = createWorld();
  world.gravity = slope(6.5);
  for (const solid of buildTinyTableSolids()) world.put(solid);
  const start = { at: [220, 80, 13.5] };
  const ball = world.add(start);
  const prng = makePrng(seed);
  const launch = () => world.push(ball, [0, 1.78 + prng() * 0.4, 0]);

  let score = 0, ballsLeft = 3, actionIdx = 0;
  let lastBumperStep = -1;
  launch();
  for (let step = 0; step < MAX_STEPS && ballsLeft > 0; step++) {
    while (actionIdx < actions.length && actions[actionIdx].step === step) {
      const a = actions[actionIdx++];
      world.power(a.id, Boolean(a.on));
    }
    world.step();
    for (const { solid } of world.hits) {
      if (solid.startsWith("bumper")) {
        score += 100;
        lastBumperStep = step;
      }
    }
    for (const { what, solid } of world.crossings) {
      if (what === "enter" && solid === "drain") {
        ballsLeft--;
        world.place(ball, start);
        world.power("left", false);
        world.power("right", false);
        if (ballsLeft > 0) launch();
      }
    }
    const b = world.balls[0];
    if (step >= minNextStep && b && b.x < 195 && b.y < 245 && b.y > 70 && b.vy < -0.05) {
      return { done: false, step, score, ballsLeft, lastBumperStep, actions };
    }
  }
  return { done: true, step: MAX_STEPS, score, ballsLeft, lastBumperStep, actions };
}

if (!isMainThread) {
  const { task } = workerData;
  if (task.type === "policy_batch") {
    const rng = makePrng(task.rngSeed);
    const results = [];
    for (let i = 0; i < task.count; i++) {
      const p = samplePolicy(rng);
      const r = runRichPolicy(task.seed, p);
      results.push({ score: r.score, balls_left: r.balls_left, actions: r.actions });
    }
    results.sort((a, b) => b.score - a.score || b.balls_left - a.balls_left);
    parentPort.postMessage(results.slice(0, 8));
  } else if (task.type === "beam_expand") {
    const { seed, state, delayGrid, holds } = task;
    const children = [];
    const { step: s0, actions: prefix, x } = state;
    const sides = x < -40 ? ["left", "both"] : x > 40 ? ["right", "both"] : ["left", "right", "both"];

    for (const side of sides) {
      for (const d of delayGrid) {
        const fs = s0 + d;
        if (fs >= MAX_STEPS) continue;
        for (const h of holds) {
          const shot = side === "both"
            ? [
                { step: fs, id: "left", on: true },
                { step: fs, id: "right", on: true },
                { step: Math.min(fs + h, MAX_STEPS - 1), id: "left", on: false },
                { step: Math.min(fs + h, MAX_STEPS - 1), id: "right", on: false },
              ]
            : [
                { step: fs, id: side, on: true },
                { step: Math.min(fs + h, MAX_STEPS - 1), id: side, on: false },
              ];
          const res = evalShot(seed, prefix, shot, fs + h + 90);
          children.push({
            ...res,
            shotStart: fs,
            side,
            hold: h,
            dScore: res.score - state.score,
            dBalls: res.ballsLeft - state.ballsLeft,
          });
        }
      }
    }
    // Fine refinement (±1, ±2, ±3) around top 6 children by score + remaining time value
    const valFn = (c) => c.score + c.ballsLeft * 1200 + (c.done ? 0 : (MAX_STEPS - c.step) * 0.72);
    children.sort((a, b) => valFn(b) - valFn(a));
    const topSeeds = children.slice(0, 6);
    for (const ts of topSeeds) {
      for (const delta of [-4, -2, -1, 1, 2, 4]) {
        const fs = ts.shotStart + delta;
        if (fs < s0 || fs >= MAX_STEPS) continue;
        const h = ts.hold;
        const shot = ts.side === "both"
          ? [
              { step: fs, id: "left", on: true },
              { step: fs, id: "right", on: true },
              { step: Math.min(fs + h, MAX_STEPS - 1), id: "left", on: false },
              { step: Math.min(fs + h, MAX_STEPS - 1), id: "right", on: false },
            ]
          : [
              { step: fs, id: ts.side, on: true },
              { step: Math.min(fs + h, MAX_STEPS - 1), id: ts.side, on: false },
            ];
        const res = evalShot(seed, prefix, shot, fs + h + 90);
        children.push({
          ...res,
          shotStart: fs,
          side: ts.side,
          hold: h,
          dScore: res.score - state.score,
          dBalls: res.ballsLeft - state.ballsLeft,
        });
      }
    }
    children.sort((a, b) => valFn(b) - valFn(a));
    // Return top 6 diverse children from this parent
    const picked = [];
    const seen = new Set();
    for (const c of children) {
      const k = `${c.score}|${c.step}|${c.ballsLeft}`;
      if (seen.has(k)) continue;
      seen.add(k);
      picked.push(c);
      if (picked.length >= 6) break;
    }
    parentPort.postMessage(picked);
  } else if (task.type === "refine_hc") {
    const { seed, initActions, rounds, rngSeed } = task;
    const rng = makePrng(rngSeed);
    let bestPulses = actionsToPulses(initActions);
    let bestEval = fastEval(seed, pulsesToActions(bestPulses), MAX_STEPS);
    const shifts = [-48, -24, -16, -12, -8, -6, -4, -3, -2, -1, 1, 2, 3, 4, 6, 8, 12, 16, 24, 48];
    const fineShifts = [-5, -3, -2, -1, 1, 2, 3, 5];

    for (let r = 0; r < rounds; r++) {
      if (bestPulses.length === 0) break;
      const cand = bestPulses.map((p) => ({ ...p }));
      const mode = rng();
      const idx = Math.floor(rng() * cand.length);
      if (mode < 0.45) {
        const sArr = r > rounds * 0.6 ? fineShifts : shifts;
        const ds = sArr[Math.floor(rng() * sArr.length)];
        cand[idx].start = Math.max(0, Math.min(MAX_STEPS - 2, cand[idx].start + ds));
        cand[idx].end = Math.max(cand[idx].start + 4, Math.min(MAX_STEPS - 1, cand[idx].end + ds));
      } else if (mode < 0.68) {
        const dh = shifts[Math.floor(rng() * shifts.length)];
        cand[idx].end = Math.max(cand[idx].start + 4, Math.min(MAX_STEPS - 1, cand[idx].end + dh));
      } else if (mode < 0.78) {
        cand[idx].id = cand[idx].id === "left" ? "right" : "left";
      } else if (mode < 0.88) {
        // Simultaneous 2-pulse jitter
        const ds1 = shifts[Math.floor(rng() * shifts.length)];
        cand[idx].start = Math.max(0, Math.min(MAX_STEPS - 2, cand[idx].start + ds1));
        cand[idx].end = Math.max(cand[idx].start + 4, Math.min(MAX_STEPS - 1, cand[idx].end + ds1));
        const idx2 = Math.floor(rng() * cand.length);
        const ds2 = fineShifts[Math.floor(rng() * fineShifts.length)];
        cand[idx2].start = Math.max(0, Math.min(MAX_STEPS - 2, cand[idx2].start + ds2));
        cand[idx2].end = Math.max(cand[idx2].start + 4, Math.min(MAX_STEPS - 1, cand[idx2].end + ds2));
      } else if (mode < 0.94) {
        cand.splice(idx, 1);
      } else {
        // Insert a pulse
        const ref = cand[idx];
        const st = Math.max(0, Math.min(MAX_STEPS - 20, ref.end + 10 + Math.floor(rng() * 120)));
        const h = 10 + Math.floor(rng() * 40);
        cand.push({ id: rng() < 0.5 ? "left" : "right", start: st, end: Math.min(MAX_STEPS - 1, st + h) });
        cand.sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
      }
      const ev = fastEval(seed, pulsesToActions(cand), MAX_STEPS);
      if (
        ev.score > bestEval.score ||
        (ev.score === bestEval.score && ev.balls_left > bestEval.balls_left) ||
        (ev.score === bestEval.score && ev.balls_left === bestEval.balls_left && cand.length < bestPulses.length)
      ) {
        bestPulses = cand;
        bestEval = ev;
      }
    }
    parentPort.postMessage({ ...bestEval, actions: pulsesToActions(bestPulses) });
  }
} else {
  const NUM_WORKERS = Number(process.env.WORKERS || 24);
  const SEEDS = process.env.SEEDS ? process.env.SEEDS.split(",").map(Number) : [42, 99, 1337];

  function runWorker(task) {
    return new Promise((resolve, reject) => {
      const w = new Worker(new URL(import.meta.url), { workerData: { task } });
      w.on("message", resolve);
      w.on("error", reject);
      w.on("exit", (code) => {
        if (code !== 0) reject(new Error(`Worker exited with ${code}`));
      });
    });
  }

  async function optimizeSeed(seed) {
    const t0 = performance.now();
    console.log(`\n=== Optimizing tiny_table s${seed} (workers=${NUM_WORKERS}) ===`);

    // Stage A: Parallel policy sampling
    const pTasks = [];
    for (let i = 0; i < NUM_WORKERS; i++) {
      pTasks.push(runWorker({ type: "policy_batch", seed, count: 160, rngSeed: seed * 1009 + i * 7919 + 13 }));
    }
    const pResults = (await Promise.all(pTasks)).flat();
    pResults.sort((a, b) => b.score - a.score || b.balls_left - a.balls_left);
    console.log(`[Stage A] Policy best s${seed}: top=${pResults.slice(0, 5).map((r) => `${r.score}(b${r.balls_left})`).join(", ")} (${((performance.now() - t0) / 1000).toFixed(1)}s)`);

    // Stage B: Parallel rolling-horizon beam search
    const BEAM_WIDTH = 20;
    const delayGrid = [0, 5, 10, 15, 20, 26, 32, 38, 45, 52, 60, 70, 82, 96, 112];
    const holds = [14, 26, 44];
    const init = findNextApproach(seed, [], 0);
    let beam = [{ ...init, actions: [] }];
    const finished = [];

    for (let depth = 0; depth < 52 && beam.length > 0; depth++) {
      const active = [];
      for (const st of beam) {
        if (st.done) finished.push(st);
        else active.push(st);
      }
      if (active.length === 0) break;

      const expansions = await Promise.all(
        active.map((state) => runWorker({ type: "beam_expand", seed, state, delayGrid, holds }))
      );
      const allChildren = expansions.flat();
      // Score for beam survival: reward score + keep balls alive + favor faster cycle (more remaining steps)
      const beamVal = (c) => c.score + c.ballsLeft * 1000 + (c.done ? 0 : (MAX_STEPS - c.step) * 0.78);
      allChildren.sort((a, b) => beamVal(b) - beamVal(a));

      const nextBeam = [];
      const seen = new Set();
      for (const c of allChildren) {
        const key = `${c.score}|${Math.floor(c.step / 12)}|${c.ballsLeft}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (c.done) {
          finished.push(c);
        } else {
          const ap = findNextApproach(seed, c.actions, c.step);
          if (ap.done) finished.push({ ...ap, actions: c.actions });
          else nextBeam.push({ ...ap, actions: c.actions });
        }
        if (nextBeam.length >= BEAM_WIDTH) break;
      }
      beam = nextBeam;
      const maxS = Math.max(...finished.map((x) => x.score), ...beam.map((x) => x.score), 0);
      if (depth % 4 === 0 || beam.length === 0) {
        console.log(`[Stage B] s${seed} d=${depth} active=${beam.length} fin=${finished.length} best_so_far=${maxS} (${((performance.now() - t0) / 1000).toFixed(1)}s)`);
      }
    }
    finished.push(...beam); finished.sort((a, b) => b.score - a.score || b.ballsLeft - a.ballsLeft);
    console.log(`[Stage B] Beam best s${seed}: top=${finished.slice(0, 5).map((r) => `${r.score}(b${r.ballsLeft})`).join(", ")} (${((performance.now() - t0) / 1000).toFixed(1)}s)`);

    // Stage C: Multi-start parallel exact pulse-timing hill-climb
    const seedsForHc = [];
    // Include v1 replay
    const v1Path = `/dev/shm/pinertia_v2_work/ref_v1/ext_js_pinertia_tiny_table_s${seed}_tas.json`;
    if (fs.existsSync(v1Path)) {
      const v1 = JSON.parse(fs.readFileSync(v1Path, "utf8"));
      seedsForHc.push({ src: "v1", actions: v1.actions });
    }
    for (const r of finished.slice(0, 12)) seedsForHc.push({ src: "beam", actions: r.actions });
    for (const r of pResults.slice(0, 10)) seedsForHc.push({ src: "policy", actions: r.actions });

    const hcTasks = seedsForHc.map((item, i) =>
      runWorker({
        type: "refine_hc",
        seed,
        initActions: item.actions,
        rounds: 900,
        rngSeed: seed * 31337 + i * 997 + 7,
      })
    );
    const hcResults = await Promise.all(hcTasks);
    hcResults.sort((a, b) => b.score - a.score || b.balls_left - a.balls_left || a.actions.length - b.actions.length);
    let best = hcResults[0];
    console.log(`[Stage C1] HC best s${seed}: top=${hcResults.slice(0, 5).map((r) => `${r.score}(b${r.balls_left},a${r.actions.length})`).join(", ")} (${((performance.now() - t0) / 1000).toFixed(1)}s)`);

    // Stage C2: Polish the top 3 winners with 16 parallel workers x 1200 rounds!
    const c2Tasks = [];
    for (let i = 0; i < 16; i++) {
      const src = hcResults[i % Math.min(3, hcResults.length)];
      c2Tasks.push(
        runWorker({
          type: "refine_hc",
          seed,
          initActions: src.actions,
          rounds: 1200,
          rngSeed: seed * 99991 + i * 4999 + 101,
        })
      );
    }
    const c2Results = await Promise.all(c2Tasks);
    c2Results.push(best);
    c2Results.sort((a, b) => b.score - a.score || b.balls_left - a.balls_left || a.actions.length - b.actions.length);
    best = c2Results[0];
    const dt = ((performance.now() - t0) / 1000).toFixed(1);
    console.log(`[DONE] s${seed} (${dt}s): score=${best.score} bumpers=${best.bumper_hits} balls_left=${best.balls_left} actions=${best.actions.length}`);

    // Double-run verify with adapter.mjs replayTinyTable
    const r1 = replayTinyTable(seed, best.actions, MAX_STEPS);
    const r2 = replayTinyTable(seed, best.actions, MAX_STEPS);
    if (r1.determinism_hash !== r2.determinism_hash) {
      throw new Error(`Hash mismatch on s${seed}`);
    }
    const outFile = `ext_js_pinertia_tiny_table_s${seed}_tas_v2.json`;
    const doc = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: `tiny_table_s${seed}`,
      rng_seed: seed,
      tick_rate_hz: TICK_RATE_HZ,
      actions: best.actions,
      final_score: r1.score,
      frames_or_moves: r1.frames_or_moves,
      metric_label: "score",
      higher_is_better: true,
      determinism_hash: r1.determinism_hash,
      agent_id: "tas_flipper_beam_hc_v2",
      verified_at: new Date().toISOString(),
      verified_double_run: true,
      extra: {
        table: "tiny_table",
        source: "examples/table.html",
        bumper_hits: r1.bumper_hits,
        balls_left: r1.balls_left,
        max_steps: MAX_STEPS,
        action_count: best.actions.length,
        method: "stageA_rich_policy_4k + stageB_rolling_horizon_beam_w20 + stageC_multistart_240hz_hc",
      },
    };
    fs.writeFileSync(path.join(OUT_DIR, outFile), JSON.stringify(doc, null, 2) + "\n");
    return {
      level_id: `tiny_table_s${seed}`,
      seed,
      tas_v2_file: outFile,
      score: r1.score,
      bumper_hits: r1.bumper_hits,
      balls_left: r1.balls_left,
      frames: r1.frames_or_moves,
      actions: best.actions.length,
      hash: r1.determinism_hash,
      elapsed_s: Number(dt),
    };
  }

  (async () => {
    const summary = [];
    for (const seed of SEEDS) {
      summary.push(await optimizeSeed(seed));
    }
    fs.writeFileSync("/dev/shm/pinertia_v2_work/summary_v2.json", JSON.stringify(summary, null, 2) + "\n");
    console.log("\nSUMMARY_V2:", JSON.stringify(summary, null, 2));
  })();
}
