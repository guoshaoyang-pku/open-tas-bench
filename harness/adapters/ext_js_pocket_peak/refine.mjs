import fs from "node:fs";
import path from "node:path";
import { FRAGMENTS, SUMMIT } from "./physics_bundle.mjs";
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
const angleDeg = (fx, fz, tx, tz) => normDeg(Math.atan2(tz - fz, tx - fx) * RAD_TO_DEG);
const distXZ = (ax, az, bx, bz) => Math.hypot(bx - ax, bz - az);

function targetPos(s, goal) {
  if (goal.type === "frag") {
    const f = FRAGMENTS[goal.idx];
    return { x: f.x, y: f.y + Math.sin(s.worldTime * 2 + goal.idx) * 0.13, z: f.z };
  }
  return { x: SUMMIT.x, y: SUMMIT.y + Math.sin(s.worldTime * 2) * 0.16, z: SUMMIT.z };
}

function goalDone(s, goal) {
  return goal.type === "frag" ? !!(s.fragmentsMask & (1 << goal.idx)) : s.mode === "won";
}

function parseTok(tok) {
  if (tok === "N") return { move: false, deg: 0, jumpHeld: false, run: false };
  if (tok === "J") return { move: false, deg: 0, jumpHeld: true, run: false };
  const parts = tok.split(":");
  return { move: true, deg: parseInt(parts[1], 10), jumpHeld: parts[2] === "1", run: parts[3] === "1" };
}

// Fine beam search across all 4 legs simultaneously (keeping top K partial trajectories that finish leg i earliest & best-aligned for leg i+1)
function solveFine102() {
  const goals = [
    { type: "frag", idx: 1 },
    { type: "frag", idx: 0 },
    { type: "frag", idx: 2 },
    { type: "summit" },
  ];

  // Expand each leg with a fine beam; keep a set of diverse arrival states for chaining
  function expandLeg(startNodes, goal, nextGoal, { beamWidth = 96, macroTicks = 4, maxSteps = 100, angleOffsets = [0, -10, 10, -25, 25, -50, 50], keepArrivals = 18 } = {}) {
    let beam = startNodes.map((n) => ({ ...n, score: 0 }));
    const arrivals = [];
    let bestArrivalTick = Infinity;

    for (let stepIdx = 0; stepIdx < maxSteps; stepIdx++) {
      // Allow up to 16 extra ticks past first arrival so next-leg alignment can win
      if (arrivals.length >= keepArrivals && beam[0]?.state.tick > bestArrivalTick + 16) break;
      const nextBeam = [];

      for (const node of beam) {
        const s0 = node.state;
        if (s0.tick > bestArrivalTick + 20) continue;
        const p0 = s0.player.position;
        const t0 = targetPos(s0, goal);
        const baseDeg = angleDeg(p0.x, p0.z, t0.x, t0.z);
        const dXZ = distXZ(p0.x, p0.z, t0.x, t0.z);

        const jumpsLeft = s0.player.grounded || s0.player.coyote > 0 || s0.player.jumps < 2;
        const jumpModes = [0];
        if (jumpsLeft || s0.prevJumpHeld) jumpModes.push(1);
        if (jumpsLeft && s0.prevJumpHeld && !s0.player.grounded) jumpModes.push(3);

        // When very close to pickup, also allow steering toward nextGoal (momentum-preserving clip!)
        const candDegs = new Set();
        const offs = dXZ < 2.5 ? [0, -8, 8, -20, 20, -45, 45, -90, 90] : angleOffsets;
        for (const o of offs) candDegs.add(normDeg(baseDeg + o));
        if (nextGoal && dXZ < 2.2) {
          const nt = targetPos(s0, nextGoal);
          const nDeg = angleDeg(p0.x, p0.z, nt.x, nt.z);
          candDegs.add(nDeg);
          candDegs.add(normDeg(nDeg - 25));
          candDegs.add(normDeg(nDeg + 25));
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
              if (ns.falls > 0 || ns.deaths > 0 || ns.hits > 0 || ns.player.position.y < -1.5) {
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
              // Score arrival by tick + alignment toward nextGoal
              let aScore = ns.tick;
              if (nextGoal) {
                const nt = targetPos(ns, nextGoal);
                const np = ns.player.position;
                const nd = Math.max(0.01, distXZ(np.x, np.z, nt.x, nt.z));
                const nvToward = (ns.player.velocity.x * (nt.x - np.x) + ns.player.velocity.z * (nt.z - np.z)) / nd;
                aScore += nd * 10.0 - nvToward * 1.1;
                if (np.y < nt.y - 0.5 && !ns.player.grounded && ns.player.jumps >= 2 && ns.player.velocity.y < 0) aScore += 30;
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

            let sc = d3 * 2.2 + dH * 0.9 - vToward * 0.14 + ns.tick * 0.008;
            if (dy > 0.6 && !ns.player.grounded && ns.player.jumps >= 2 && v.y < 0) sc += 4.5 * dy;
            if (p.y < -0.3) sc += 18.0 * Math.abs(p.y);
            if (ns.player.grounded) sc -= 0.12;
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
        const v = n.state.velocity || n.state.player.velocity;
        const key = `${Math.round(p.x * 3)}:${Math.round(p.y * 3)}:${Math.round(p.z * 3)}:${n.state.player.grounded ? 1 : 0}:${n.state.player.jumps}:${Math.round(v.x * 0.4)}:${Math.round(v.z * 0.4)}`;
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
      beamWidth: i === 1 ? 110 : 88,
      macroTicks: 4,
      maxSteps: 110,
      keepArrivals: i === goals.length - 1 ? 8 : 16,
    });
    if (nodes.length === 0) throw new Error(`Leg ${i} failed`);
    console.log(`  leg ${i} done: ${nodes.length} arrivals, earliest tick=${Math.min(...nodes.map((n) => n.state.tick))}, best aScore tick=${nodes[0].state.tick}`);
  }
  nodes.sort((a, b) => a.state.tick - b.state.tick);
  return nodes[0];
}

// Fast deterministic PRNG (Mulberry32) for reproducible hill-climbing refinement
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

function optimizeActions(initActions, iters = 16000) {
  const rng = mulberry32(20261226);
  let best = initActions.slice();
  let bestState = runReplay(best);
  if (bestState.mode !== "won") throw new Error("Initial actions do not win");
  let bestTicks = bestState.tick;
  let improved = 0;

  for (let it = 0; it < iters; it++) {
    const cand = best.slice(0, bestTicks);
    const r = rng();

    if (r < 0.30) {
      // Angle window perturbation
      const start = Math.floor(rng() * cand.length);
      const len = 1 + Math.floor(rng() * 14);
      const delta = Math.round((rng() - 0.5) * 32);
      if (delta === 0) continue;
      for (let i = start; i < Math.min(cand.length, start + len); i++) {
        const p = parseTok(cand[i]);
        if (p.move) cand[i] = encodeAction({ deg: p.deg + delta, jumpHeld: p.jumpHeld, run: true });
      }
    } else if (r < 0.55) {
      // Straighten window to single angle (smooths micro-wobbles!)
      const start = Math.floor(rng() * cand.length);
      const len = 3 + Math.floor(rng() * 24);
      const ref = parseTok(cand[Math.min(cand.length - 1, start + Math.floor(len / 2))]);
      if (!ref.move) continue;
      for (let i = start; i < Math.min(cand.length, start + len); i++) {
        const p = parseTok(cand[i]);
        cand[i] = encodeAction({ deg: ref.deg, jumpHeld: p.jumpHeld, run: true });
      }
    } else if (r < 0.78) {
      // Toggle jumpHeld on a short window (short-hop / late-jump / early-release!)
      const start = Math.floor(rng() * cand.length);
      const len = 1 + Math.floor(rng() * 8);
      const jv = rng() < 0.5;
      for (let i = start; i < Math.min(cand.length, start + len); i++) {
        const p = parseTok(cand[i]);
        cand[i] = encodeAction({ deg: p.move ? p.deg : 0, jumpHeld: jv, run: p.move ? p.run : false });
      }
    } else {
      // Delete 1-2 ticks (time compression!)
      const idx = Math.floor(rng() * cand.length);
      const del = rng() < 0.7 ? 1 : 2;
      cand.splice(idx, Math.min(del, cand.length - idx));
    }

    const s = runReplay(cand);
    if (s.mode === "won" && s.falls === 0 && s.deaths === 0 && s.hits === 0 && s.tick < bestTicks) {
      best = cand.slice(0, s.tick);
      bestState = s;
      bestTicks = s.tick;
      improved++;
      if (improved % 5 === 0 || bestTicks <= 560) {
        console.log(`  [iter ${it}] NEW BEST: ${bestTicks} ticks (${s.elapsed.toFixed(4)}s) frags=${JSON.stringify(s.fragmentTicks)}`);
      }
    }
  }
  console.log(`  Hill-climb complete: ${improved} improvements, ${initActions.length} -> ${bestTicks} ticks`);
  return { actions: best, state: bestState };
}

const t0 = Date.now();
console.log("=== Pocket Peak Fine Beam + Momentum Clip + Hill-Climb TAS Refinement ===");
const fine = solveFine102();
console.log(`Fine beam winner: ${fine.state.tick} ticks (${fine.state.elapsed.toFixed(4)}s) frags=${JSON.stringify(fine.state.fragmentTicks)} coins=${fine.state.coinsCount}`);

// Compare against prior best run JSON if exists
const prevPath = "/tmp/open-tas-build-pocket-peak/runs/ext_js_pocket_peak_tas_beam_fast.json";
let seedActions = fine.actions;
let prevTicks = Infinity;
if (fs.existsSync(prevPath)) {
  const prev = JSON.parse(fs.readFileSync(prevPath, "utf8"));
  prevTicks = prev.frames_or_moves;
  console.log(`Prior beam best: ${prevTicks} ticks`);
  if (prevTicks < fine.state.tick) {
    seedActions = prev.actions;
  }
}

const refined = optimizeActions(seedActions, 18000);
console.log(`Refined final: ${refined.state.tick} ticks (${refined.state.elapsed.toFixed(4)}s) falls=${refined.state.falls} deaths=${refined.state.deaths} hits=${refined.state.hits} frags=${JSON.stringify(refined.state.fragmentTicks)}`);

// Double-run determinism check
const s1 = runReplay(refined.actions);
const s2 = runReplay(refined.actions);
const h1 = computeDeterminismHash(s1, refined.actions);
const h2 = computeDeterminismHash(s2, refined.actions);
if (h1 !== h2) throw new Error("Determinism mismatch!");

const sum = stateSummary(s1);
const outPath = "/tmp/open-tas-build-pocket-peak/runs/ext_js_pocket_peak_tas_refined_fast.json";
const rec = {
  schema_version: "1.0",
  game_id: GAME_ID,
  commit_sha: COMMIT_SHA,
  level_id: LEVEL_ID,
  rng_seed: 20261226,
  tick_rate_hz: TICK_RATE_HZ,
  actions: refined.actions,
  final_score: sum.ticks,
  frames_or_moves: sum.ticks,
  metric_label: "ticks_to_summit_win",
  higher_is_better: false,
  determinism_hash: h1,
  agent_id: "tas_beam_refined_102",
  verified_at: new Date().toISOString(),
  verified_double_run: true,
  notes: "120 Hz fixed-dt fine beam search (macro=4, beam=88-110, momentum-preserving clip shaping on frag1->frag0->frag2->summit) + 18,000-iter deterministic hill-climb/time-compression refinement. 0 falls, 0 deaths, 0 hits.",
  extra: {
    actions_sha256: hashActions(refined.actions),
    winning_route: "refined_102",
    fragment_order: [1, 0, 2],
    prior_beam_ticks: prevTicks,
    fine_beam_ticks: fine.state.tick,
    ...sum,
  },
};
fs.writeFileSync(outPath, JSON.stringify(rec, null, 2));
console.log(`Saved ${outPath}`);
console.log(`determinism_hash: ${h1}`);
console.log(`actions_sha256:   ${rec.extra.actions_sha256}`);
console.log(`Wall time: ${((Date.now() - t0) / 1000).toFixed(2)}s`);
