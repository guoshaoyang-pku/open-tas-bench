import fs from "node:fs";
import path from "node:path";
import { BOUNCE, FRAGMENTS, SUMMIT } from "./physics_bundle.mjs";
import {
  COMMIT_SHA,
  GAME_ID,
  LEVEL_ID,
  TICK_RATE_HZ,
  cloneState,
  computeDeterminismHash,
  createState,
  encodeAction,
  hashActions,
  runReplay,
  stateSummary,
  step,
} from "./adapter.mjs";

const RAD_TO_DEG = 180 / Math.PI;
const normDeg = (d) => ((Math.round(d) % 360) + 360) % 360;
const angDiff = (a, b) => {
  let d = ((b - a + 540) % 360) - 180;
  return d;
};
const angleDeg = (fx, fz, tx, tz) => normDeg(Math.atan2(tz - fz, tx - fx) * RAD_TO_DEG);
const distXZ = (ax, az, bx, bz) => Math.hypot(bx - ax, bz - az);

function targetPos(s, goal) {
  if (goal.type === "frag") {
    const f = FRAGMENTS[goal.idx];
    return { x: f.x, y: f.y + Math.sin(s.worldTime * 2 + goal.idx) * 0.13, z: f.z };
  }
  if (goal.type === "summit") {
    return { x: SUMMIT.x, y: SUMMIT.y + Math.sin(s.worldTime * 2) * 0.16, z: SUMMIT.z };
  }
  return { x: goal.x, y: goal.y, z: goal.z };
}

function goalDone(s, goal) {
  if (goal.type === "frag") return !!(s.fragmentsMask & (1 << goal.idx));
  if (goal.type === "summit") return s.mode === "won";
  const p = s.player.position;
  return (
    distXZ(p.x, p.z, goal.x, goal.z) <= (goal.radius ?? 0.9) &&
    Math.abs(p.y - goal.y) <= (goal.yTol ?? 1.2)
  );
}

function parseTok(tok) {
  if (tok === "N") return { move: false, deg: 0, jumpHeld: false, run: false };
  if (tok === "J") return { move: false, deg: 0, jumpHeld: true, run: false };
  const parts = tok.split(":");
  return { move: true, deg: parseInt(parts[1], 10), jumpHeld: parts[2] === "1", run: parts[3] === "1" };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Evaluate partial/full trajectory up to maxTicks
function isCleanWin(s) {
  return s.mode === "won" && s.fragmentsCount === 3 && s.falls === 0 && s.deaths === 0 && s.hits === 0;
}

// Multi-leg fine beam search with momentum-clip arrival shaping
function solvePermFine(perm, opts = {}) {
  const goals = perm.map((idx) => ({ type: "frag", idx }));
  goals.push({ type: "summit" });

  function expandLeg(startNodes, goal, nextGoal, cfg) {
    const {
      beamWidth = 120,
      macroTicks = 4,
      maxSteps = 120,
      angleOffsets = [0, -10, 10, -24, 24, -48, 48],
      keepArrivals = 18,
      extraTickWindow = 18,
    } = cfg;

    let beam = startNodes.map((n) => ({ ...n, score: 0 }));
    const arrivals = [];
    let bestArrivalTick = Infinity;

    for (let stepIdx = 0; stepIdx < maxSteps; stepIdx++) {
      if (arrivals.length >= keepArrivals && beam[0]?.state.tick > bestArrivalTick + extraTickWindow) break;
      const nextBeam = [];

      for (const node of beam) {
        const s0 = node.state;
        if (s0.tick > bestArrivalTick + extraTickWindow + 4) continue;
        const p0 = s0.player.position;
        const t0 = targetPos(s0, goal);
        const baseDeg = angleDeg(p0.x, p0.z, t0.x, t0.z);
        const dXZ = distXZ(p0.x, p0.z, t0.x, t0.z);

        const jumpsLeft = s0.player.grounded || s0.player.coyote > 0 || s0.player.jumps < 2;
        const jumpModes = [0];
        if (jumpsLeft || s0.prevJumpHeld) jumpModes.push(1);
        if (jumpsLeft && s0.prevJumpHeld && !s0.player.grounded) jumpModes.push(3);

        const candDegs = new Set();
        const offs = dXZ < 2.6 ? [0, -8, 8, -20, 20, -45, 45, -85, 85] : angleOffsets;
        for (const o of offs) candDegs.add(normDeg(baseDeg + o));
        if (nextGoal && dXZ < 2.4) {
          const nt = targetPos(s0, nextGoal);
          const nDeg = angleDeg(p0.x, p0.z, nt.x, nt.z);
          candDegs.add(nDeg);
          candDegs.add(normDeg(nDeg - 20));
          candDegs.add(normDeg(nDeg + 20));
          candDegs.add(normDeg(baseDeg + angDiff(baseDeg, nDeg) * 0.5));
        }

        for (const deg of candDegs) {
          for (const jm of jumpModes) {
            const ns = cloneState(s0);
            const acts = [];
            let bad = false;
            let hit = false;
            for (let k = 0; k < macroTicks; k++) {
              const jumpHeld = jm === 1 ? true : jm === 3 ? k >= 1 : false;
              const tok = encodeAction({ deg, jumpHeld, run: true });
              step(ns, tok);
              acts.push(tok);
              if (ns.falls > 0 || ns.deaths > 0 || ns.hits > 0 || ns.player.position.y < -1.8) {
                bad = true;
                break;
              }
              if (goalDone(ns, goal)) {
                hit = true;
                break;
              }
            }
            if (bad) continue;
            if (hit) {
              if (ns.tick < bestArrivalTick) bestArrivalTick = ns.tick;
              let aScore = ns.tick;
              if (nextGoal) {
                const nt = targetPos(ns, nextGoal);
                const np = ns.player.position;
                const nd = Math.max(0.01, distXZ(np.x, np.z, nt.x, nt.z));
                const nvToward = (ns.player.velocity.x * (nt.x - np.x) + ns.player.velocity.z * (nt.z - np.z)) / nd;
                aScore += nd * 9.5 - nvToward * 1.4;
                if (ns.player.grounded) aScore -= 1.2;
                if (np.y < nt.y - 0.5 && !ns.player.grounded && ns.player.jumps >= 2 && ns.player.velocity.y < 0) aScore += 28;
              }
              arrivals.push({ state: ns, actions: node.actions.concat(acts), aScore });
              continue;
            }
            const p = ns.player.position;
            const v = ns.player.velocity;
            const t = targetPos(ns, goal);
            const dx = t.x - p.x;
            const dz = t.z - p.z;
            const dH = Math.hypot(dx, dz);
            const dy = t.y - (p.y + 0.65);
            const d3 = Math.hypot(dx, dy, dz);
            const vToward = (v.x * dx + v.z * dz) / Math.max(0.01, dH);

            let sc = d3 * 2.1 + dH * 0.9 - vToward * 0.14 + ns.tick * 0.008;
            if (dy > 0.6 && !ns.player.grounded && ns.player.jumps >= 2 && v.y < 0) sc += 4.5 * dy;
            if (p.y < -0.3) sc += 18.0 * Math.abs(p.y);
            if (ns.player.grounded) sc -= 0.14;
            nextBeam.push({ state: ns, actions: node.actions.concat(acts), score: sc });
          }
        }
      }

      if (nextBeam.length === 0) break;
      nextBeam.sort((a, b) => a.score - b.score);
      const pruned = [];
      const seen = new Set();
      for (const n of nextBeam) {
        const p = n.state.player.position;
        const v = n.state.player.velocity;
        const key = `${Math.round(p.x * 3)}:${Math.round(p.y * 3)}:${Math.round(p.z * 3)}:${n.state.player.grounded ? 1 : 0}:${n.state.player.jumps}:${Math.round(v.x * 0.45)}:${Math.round(v.z * 0.45)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        pruned.push(n);
        if (pruned.length >= beamWidth) break;
      }
      beam = pruned;
    }

    arrivals.sort((a, b) => a.aScore - b.aScore);
    const out = [];
    const seenArr = new Set();
    for (const a of arrivals) {
      const p = a.state.player.position;
      const key = `${a.state.tick}:${Math.round(p.x * 3)}:${Math.round(p.z * 3)}:${a.state.player.jumps}`;
      if (seenArr.has(key)) continue;
      seenArr.add(key);
      out.push(a);
      if (out.length >= keepArrivals) break;
    }
    return out;
  }

  let nodes = [{ state: createState(), actions: [] }];
  for (let i = 0; i < goals.length; i++) {
    const goal = goals[i];
    const nextGoal = i + 1 < goals.length ? goals[i + 1] : null;
    nodes = expandLeg(nodes, goal, nextGoal, {
      beamWidth: opts.beamWidth ?? 120,
      macroTicks: opts.macroTicks ?? 4,
      maxSteps: opts.maxSteps ?? 120,
      keepArrivals: i === goals.length - 1 ? 8 : 16,
      extraTickWindow: opts.extraTickWindow ?? 18,
    });
    if (nodes.length === 0) return null;
  }
  nodes.sort((a, b) => a.state.tick - b.state.tick);
  return { name: `fine_${perm.join("")}`, perm, ...nodes[0] };
}

// Compute a continuous proxy score for SA when actions barely win or to break tick ties:
// Primary: integer ticks (smaller is better).
// Secondary (when ticks equal): smaller final distance to summit center (gives slack to delete another tick!).
function evalCand(cand) {
  const s = runReplay(cand);
  if (!isCleanWin(s)) return null;
  const p = s.player.position;
  const sy = SUMMIT.y + Math.sin(s.worldTime * 2) * 0.16;
  const dEnd = Math.hypot(p.x - SUMMIT.x, (p.y + 0.65) - sy, p.z - SUMMIT.z);
  return { s, score: s.tick + dEnd * 0.05 };
}

function getJumpEdges(actions) {
  const edges = [];
  let prev = parseTok(actions[0]).jumpHeld;
  for (let i = 1; i < actions.length; i++) {
    const cur = parseTok(actions[i]).jumpHeld;
    if (cur !== prev) edges.push(i);
    prev = cur;
  }
  return edges;
}

// Intensive Simulated Annealing + Hill-Climb + Exact Compression
function deepRefine(initActions, { seed = 1, iters = 35000, saIters = 18000, label = "run" } = {}) {
  const rng = mulberry32(seed);
  let cur = initActions.slice();
  let curEval = evalCand(cur);
  if (!curEval) throw new Error(`${label}: initial actions do not clean-win`);
  cur = cur.slice(0, curEval.s.tick);

  let best = cur.slice();
  let bestState = curEval.s;
  let bestTicks = bestState.tick;
  let bestScore = curEval.score;
  let improvements = 0;

  // Phase 1: SA + Hill-Climb with domain-specific mutation operators
  for (let it = 0; it < iters; it++) {
    const inSA = it < saIters;
    const temp = inSA ? 1.8 * Math.pow(1 - it / saIters, 1.5) : 0;
    const cand = cur.slice(0, cur.length);
    const L = cand.length;
    const r = rng();

    if (r < 0.22) {
      // Fine or coarse angle shift on a window
      const start = Math.floor(rng() * L);
      const len = 1 + Math.floor(rng() * (inSA ? 28 : 16));
      const mag = rng() < 0.55 ? 8 : 34;
      const delta = Math.round((rng() - 0.5) * mag);
      if (delta === 0) continue;
      for (let i = start; i < Math.min(L, start + len); i++) {
        const p = parseTok(cand[i]);
        if (p.move) cand[i] = encodeAction({ deg: p.deg + delta, jumpHeld: p.jumpHeld, run: true });
      }
    } else if (r < 0.38) {
      // Smooth ramp/interpolation across [start, end] (awesome for curved pre-turns!)
      const start = Math.floor(rng() * (L - 4));
      const len = 4 + Math.floor(rng() * 34);
      const end = Math.min(L - 1, start + len);
      const pa = parseTok(cand[start]);
      const pb = parseTok(cand[end]);
      if (!pa.move || !pb.move) continue;
      const diff = angDiff(pa.deg, pb.deg);
      for (let i = start; i <= end; i++) {
        const t = (i - start) / Math.max(1, end - start);
        const p = parseTok(cand[i]);
        cand[i] = encodeAction({ deg: pa.deg + diff * t, jumpHeld: p.jumpHeld, run: true });
      }
    } else if (r < 0.52) {
      // Straighten window to circular mean angle (eliminates micro-wobbles)
      const start = Math.floor(rng() * L);
      const len = 3 + Math.floor(rng() * 28);
      const end = Math.min(L, start + len);
      let sx = 0, sz = 0;
      for (let i = start; i < end; i++) {
        const p = parseTok(cand[i]);
        if (p.move) {
          sx += Math.cos(p.deg * Math.PI / 180);
          sz += Math.sin(p.deg * Math.PI / 180);
        }
      }
      if (sx === 0 && sz === 0) continue;
      const meanDeg = normDeg(Math.atan2(sz, sx) * RAD_TO_DEG);
      for (let i = start; i < end; i++) {
        const p = parseTok(cand[i]);
        cand[i] = encodeAction({ deg: meanDeg, jumpHeld: p.jumpHeld, run: true });
      }
    } else if (r < 0.68) {
      // Shift an existing jump edge by ±1..±5 ticks (exact takeoff / short-hop tuning!)
      const edges = getJumpEdges(cand);
      if (edges.length === 0) continue;
      const e = edges[Math.floor(rng() * edges.length)];
      const shift = (rng() < 0.5 ? -1 : 1) * (1 + Math.floor(rng() * 5));
      const newVal = parseTok(cand[e]).jumpHeld;
      const oldVal = !newVal;
      if (shift < 0) {
        for (let i = Math.max(0, e + shift); i < e; i++) {
          const p = parseTok(cand[i]);
          cand[i] = encodeAction({ deg: p.move ? p.deg : 0, jumpHeld: newVal, run: true });
        }
      } else {
        for (let i = e; i < Math.min(L, e + shift); i++) {
          const p = parseTok(cand[i]);
          cand[i] = encodeAction({ deg: p.move ? p.deg : 0, jumpHeld: oldVal, run: true });
        }
      }
    } else if (r < 0.80) {
      // Toggle jumpHeld on short window (creates new hop/double-jump or removes excess hold)
      const start = Math.floor(rng() * L);
      const len = 1 + Math.floor(rng() * 10);
      const jv = rng() < 0.5;
      for (let i = start; i < Math.min(L, start + len); i++) {
        const p = parseTok(cand[i]);
        cand[i] = encodeAction({ deg: p.move ? p.deg : 0, jumpHeld: jv, run: true });
      }
    } else if (r < 0.94) {
      // Time compression: delete 1-2 ticks
      const idx = Math.floor(rng() * L);
      const del = rng() < 0.72 ? 1 : 2;
      cand.splice(idx, Math.min(del, L - idx));
    } else {
      // Coupled perturbation: delete 1 tick AND smooth/shift angle near it
      const idx = Math.floor(rng() * L);
      cand.splice(idx, 1);
      const s2 = Math.max(0, idx - 12);
      const e2 = Math.min(cand.length, idx + 12);
      const delta = Math.round((rng() - 0.5) * 20);
      for (let i = s2; i < e2; i++) {
        const p = parseTok(cand[i]);
        if (p.move) cand[i] = encodeAction({ deg: p.deg + delta, jumpHeld: p.jumpHeld, run: true });
      }
    }

    const ev = evalCand(cand);
    if (!ev) continue;

    const dScore = ev.score - curEval.score;
    const accept = dScore < -1e-6 || (temp > 0 && dScore < 2.5 && rng() < Math.exp(-dScore / temp));
    if (accept) {
      cur = cand.slice(0, ev.s.tick);
      curEval = ev;
    }

    if (ev.s.tick < bestTicks || (ev.s.tick === bestTicks && ev.score < bestScore - 1e-5)) {
      const tickDrop = ev.s.tick < bestTicks;
      best = cand.slice(0, ev.s.tick);
      bestState = ev.s;
      bestTicks = ev.s.tick;
      bestScore = ev.score;
      if (tickDrop) {
        improvements++;
        console.log(`  [${label} iter=${it}] NEW BEST: ${bestTicks}t (${bestState.elapsed.toFixed(4)}s) frags=${JSON.stringify(bestState.fragmentTicks)}`);
      }
    }
  }

  // Phase 2: Exact greedy single-tick deletion pass (guarantee no redundant tick remains)
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = best.length - 1; i >= 0; i--) {
      const cand = best.slice();
      cand.splice(i, 1);
      const s = runReplay(cand);
      if (isCleanWin(s) && s.tick < bestTicks) {
        best = cand.slice(0, s.tick);
        bestState = s;
        bestTicks = s.tick;
        changed = true;
        improvements++;
        console.log(`  [${label} prune i=${i}] NEW BEST: ${bestTicks}t (${s.elapsed.toFixed(4)}s) frags=${JSON.stringify(s.fragmentTicks)}`);
        break;
      }
    }
  }

  console.log(`  [${label}] finished: ${improvements} tick drops, ${initActions.length} -> ${bestTicks}t (${bestState.elapsed.toFixed(4)}s) frags=${JSON.stringify(bestState.fragmentTicks)}`);
  return { actions: best, state: bestState, improvements };
}

const t0 = Date.now();
console.log("=== Pocket Peak TAS v2 Deep Search & SA/Hill-Climb ===");

const v1Path = "/tmp/open-tas-build-pocket-peak/runs/ext_js_pocket_peak_tas_refined_fast.json";
const v1 = JSON.parse(fs.readFileSync(v1Path, "utf8"));
console.log(`Loaded v1 baseline: ${v1.frames_or_moves}t (${v1.extra.time_s}s) frags=${JSON.stringify(v1.extra.fragment_ticks)} order=${JSON.stringify(v1.extra.fragment_order)}`);

const candidates = [];
candidates.push({ name: "v1_seed_102", perm: v1.extra.fragment_order, actions: v1.actions, ticks: v1.frames_or_moves });

// Fresh fine beam searches across the top 4 shortest Euclidean orders
const permsToSearch = [
  [0, 2, 1],
  [1, 0, 2],
  [0, 1, 2],
  [1, 2, 0],
];
for (const perm of permsToSearch) {
  const res = solvePermFine(perm, { beamWidth: 120, macroTicks: 4, maxSteps: 130, extraTickWindow: 20 });
  if (res && isCleanWin(res.state)) {
    console.log(`  [fine beam ${perm.join("->")}] won in ${res.state.tick}t (${res.state.elapsed.toFixed(4)}s) frags=${JSON.stringify(res.state.fragmentTicks)} coins=${res.state.coinsCount}`);
    candidates.push({ name: res.name, perm, actions: res.actions, ticks: res.state.tick });
  } else {
    console.log(`  [fine beam ${perm.join("->")}] no clean win`);
  }
}

// Sort seeds and run deep SA + hill-climb on top candidates + multiple seeds for v1_seed_102 and best 021
const byPerm = new Map();
for (const c of candidates) {
  const k = c.perm.join("");
  if (!byPerm.has(k) || c.ticks < byPerm.get(k).ticks) byPerm.set(k, c);
}
const work = [];
for (const c of byPerm.values()) {
  if (c.perm.join("") === "102") {
    work.push({ ...c, seed: 20261227, iters: 45000, saIters: 22000, label: "102_sa1" });
    work.push({ ...c, seed: 20261228, iters: 45000, saIters: 22000, label: "102_sa2" });
  } else if (c.perm.join("") === "021") {
    work.push({ ...c, seed: 20261229, iters: 45000, saIters: 22000, label: "021_sa1" });
    work.push({ ...c, seed: 20261230, iters: 45000, saIters: 22000, label: "021_sa2" });
  } else {
    work.push({ ...c, seed: 20261231 + parseInt(c.perm.join(""), 10), iters: 22000, saIters: 10000, label: `${c.perm.join("")}_sa` });
  }
}

// Always also refine the raw v1_seed_102 explicitly if another 102 beat it
let bestOverall = { actions: v1.actions, state: runReplay(v1.actions), label: "v1_baseline", perm: v1.extra.fragment_order };
const summaryRows = [];

for (const w of work) {
  console.log(`\nRefining ${w.label} (start=${w.ticks}t, iters=${w.iters}, sa=${w.saIters})...`);
  const ref = deepRefine(w.actions, { seed: w.seed, iters: w.iters, saIters: w.saIters, label: w.label });
  summaryRows.push({
    label: w.label,
    perm: w.perm,
    start_ticks: w.ticks,
    final_ticks: ref.state.tick,
    time_s: Number(ref.state.elapsed.toFixed(6)),
    fragment_ticks: ref.state.fragmentTicks,
    bounces: ref.state.bounces,
    jumps: ref.state.jumpsTotal,
    double_jumps: ref.state.doubleJumpsTotal,
  });
  if (ref.state.tick < bestOverall.state.tick) {
    bestOverall = { actions: ref.actions, state: ref.state, label: w.label, perm: w.perm };
  }
}

// Final polish pass starting from the global winner!
console.log(`\nFinal polish pass on global winner ${bestOverall.label} (${bestOverall.state.tick}t)...`);
const polished = deepRefine(bestOverall.actions, { seed: 999991, iters: 50000, saIters: 12000, label: "final_polish" });
if (polished.state.tick < bestOverall.state.tick) {
  bestOverall = { actions: polished.actions, state: polished.state, label: `${bestOverall.label}+polish`, perm: bestOverall.perm };
}

// Double-run determinism verification
const s1 = runReplay(bestOverall.actions);
const s2 = runReplay(bestOverall.actions);
const h1 = computeDeterminismHash(s1, bestOverall.actions);
const h2 = computeDeterminismHash(s2, bestOverall.actions);
if (h1 !== h2 || !isCleanWin(s1)) {
  throw new Error(`Determinism or win check FAILED: h1=${h1} h2=${h2} mode=${s1.mode}`);
}

const sum = stateSummary(s1);
const outPath = "/tmp/open-tas-build-pocket-peak/runs/ext_js_pocket_peak_tas_v2.json";
const rec = {
  schema_version: "1.0",
  game_id: GAME_ID,
  commit_sha: COMMIT_SHA,
  level_id: LEVEL_ID,
  rng_seed: 20261227,
  tick_rate_hz: TICK_RATE_HZ,
  actions: bestOverall.actions,
  final_score: sum.ticks,
  frames_or_moves: sum.ticks,
  metric_label: "ticks_to_summit_win",
  higher_is_better: false,
  determinism_hash: h1,
  agent_id: `tas_v2_${bestOverall.perm.join("")}`,
  verified_at: new Date().toISOString(),
  verified_double_run: true,
  notes: `120 Hz fixed-dt multi-order fine beam + SA/hill-climb/ramp-smoothing/jump-edge-shift/exact-deletion refinement (winner: ${bestOverall.label}, order ${bestOverall.perm.join("->")}->summit). 0 falls, 0 deaths, 0 hits.`,
  extra: {
    actions_sha256: hashActions(bestOverall.actions),
    winning_route: bestOverall.label,
    fragment_order: bestOverall.perm,
    v1_ticks: v1.frames_or_moves,
    delta_vs_v1_ticks: sum.ticks - v1.frames_or_moves,
    all_runs: summaryRows,
    ...sum,
  },
};
fs.writeFileSync(outPath, JSON.stringify(rec, null, 2));

console.log("\n=== FINAL RESULT ===");
console.log(`Winner: ${bestOverall.label} (order ${bestOverall.perm.join("->")}->summit)`);
console.log(`Ticks:  ${sum.ticks}t (${sum.time_s}s)  |  delta vs v1 (${v1.frames_or_moves}t): ${sum.ticks - v1.frames_or_moves}t (${((sum.ticks - v1.frames_or_moves) / 120).toFixed(4)}s)`);
console.log(`Frags:  ${JSON.stringify(sum.fragment_ticks)}  falls=${sum.falls} deaths=${sum.deaths} hits=${sum.hits} bounces=${sum.bounces} jumps=${sum.jumps} dj=${sum.double_jumps}`);
console.log(`Hash:   ${h1}`);
console.log(`Actions SHA-256: ${rec.extra.actions_sha256}`);
console.log(`Saved:  ${outPath}`);
console.log(`Wall time: ${((Date.now() - t0) / 1000).toFixed(2)}s`);
