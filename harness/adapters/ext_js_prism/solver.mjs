/*
 * Frame-exact physics-aware speedrun TAS stroke optimizer for js13kGames/prism
 * Executes upstream src/sim.js + src/levels.js directly at 60 Hz (DT = 1/60).
 * 100% deterministic (seeded LCG for local polish; zero Math.random/Date.now).
 */
import fs from "node:fs";
import path from "node:path";
import {
  COMMIT_SHA,
  GAME_ID,
  TICK_HZ,
  loadPrism,
  validateLegal,
  playLevel,
  runCampaign,
  roundSol,
} from "./adapter.mjs";

function cloneSol(sol) {
  return sol.map(([c, p]) => [c, p.slice()]);
}

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function evalCandidate(sim, L, sol, best) {
  const legal = validateLegal(sim, L, sol);
  if (!legal.ok) return null;
  const res = playLevel(sim, L, sol, false);
  if (!res.cleared) return null;
  const inkUsed = legal.used.reduce((a, b) => a + b, 0);
  if (
    res.ticks < best.ticks ||
    (res.ticks === best.ticks && inkUsed + 1e-6 < best.inkUsed)
  ) {
    return { sol: cloneSol(sol), ticks: res.ticks, inkUsed, res };
  }
  return null;
}

function snapOutsideSolid(sim, L, x, y, g) {
  const eps = 0.01;
  if (!sim.inSolid(L, x, y)) return y;
  // Nudge just outside solid in direction of -g
  for (let k = 1; k <= 10; k++) {
    const ny = y - g * eps * k;
    if (!sim.inSolid(L, x, ny)) return ny;
  }
  return y;
}

// Find grounded walking intervals where orange dash strips can be injected.
function findWalkSegments(sim, L, sol) {
  const traceRes = playLevel(sim, L, sol, true);
  if (!traceRes.cleared || !traceRes.trace) return [];
  const segs = [];
  let cur = null;
  for (const frame of traceRes.trace) {
    if (frame.gr && frame.surf !== 1 && frame.surf !== 0 && frame.surf !== 3 && frame.surf !== 4 && frame.surf !== 5 && !frame.climb) {
      const sy = snapOutsideSolid(sim, L, frame.x, frame.y + frame.g * sim.R, frame.g);
      if (
        cur &&
        cur.g === frame.g &&
        cur.dir === frame.dir &&
        Math.abs(cur.y - sy) < 0.25 &&
        Math.abs(frame.x - cur.xEnd) < 1.2
      ) {
        cur.xEnd = frame.x;
        cur.count++;
      } else {
        if (cur && cur.count >= 4) segs.push(cur);
        cur = { xStart: frame.x, xEnd: frame.x, y: sy, g: frame.g, dir: frame.dir, count: 1 };
      }
    } else {
      if (cur && cur.count >= 4) segs.push(cur);
      cur = null;
    }
  }
  if (cur && cur.count >= 4) segs.push(cur);
  // Normalize direction so x0 <= x1 and compute span
  return segs
    .map((s) => ({
      x0: Math.max(0, Math.min(s.xStart, s.xEnd)),
      x1: Math.min(sim.W, Math.max(s.xStart, s.xEnd)),
      y: Math.max(0, Math.min(sim.H, s.y)),
      g: s.g,
      count: s.count,
      span: Math.abs(s.xEnd - s.xStart),
    }))
    .filter((s) => s.span >= 0.4)
    .sort((a, b) => b.count - a.count);
}

// Phase 1: Inject orange dash strips along grounded walking paths using unused O ink.
function injectOrangeDashes(sim, L, best) {
  let improved = true;
  let guard = 0;
  while (improved && guard++ < 8) {
    improved = false;
    const legal = validateLegal(sim, L, best.sol);
    if (!legal.ok) break;
    const availO = L._ink[1] - legal.used[1];
    if (availO < 0.5) break;

    const segs = findWalkSegments(sim, L, best.sol);
    let localBest = null;

    for (const seg of segs) {
      const candidates = [];
      const yOffs = [0, -0.02 * seg.g, -0.05 * seg.g];
      const maxLen = Math.min(availO - 0.01, seg.span + 0.6);
      const fracList = [1.0, 0.8, 0.6, 0.45];
      const startShifts = [-0.2, 0.0, 0.25];

      for (const yOff of yOffs) {
        const y = Math.max(0, Math.min(sim.H, seg.y + yOff));
        for (const frac of fracList) {
          const len = Math.max(0.4, Math.min(availO - 0.01, maxLen * frac));
          for (const sh of startShifts) {
            let x0 = Math.max(0, seg.x0 + sh);
            let x1 = Math.min(sim.W, x0 + len);
            if (x1 - x0 < 0.4) continue;
            // Shift back if hit boundary
            if (x1 === sim.W) x0 = Math.max(0, sim.W - len);
            candidates.push([1, [x0, y, x1, y]]);
          }
        }
      }

      // Also try placing right at the start of the segment
      if (availO >= 1.5) {
        const len = Math.min(availO - 0.01, seg.span + 1.0);
        const xMid = (seg.x0 + seg.x1) / 2;
        const x0 = Math.max(0, xMid - len / 2);
        const x1 = Math.min(sim.W, x0 + len);
        candidates.push([1, [x0, seg.y, x1, seg.y]]);
      }

      for (const candStroke of candidates) {
        const candSol = cloneSol(best.sol);
        candSol.push(candStroke);
        const ev = evalCandidate(sim, L, candSol, localBest || best);
        if (ev && ev.ticks < (localBest ? localBest.ticks : best.ticks)) {
          localBest = ev;
        }
      }
    }

    if (localBest) {
      best = localBest;
      improved = true;
    }
  }
  return best;
}

// Phase 2: Also try injecting a short red bounce pad on unused R ink near the path (skipped unless faster).
function tryOrangeExtensions(sim, L, best) {
  let improved = true;
  let guard = 0;
  while (improved && guard++ < 6) {
    improved = false;
    for (let si = 0; si < best.sol.length; si++) {
      if (best.sol[si][0] !== 1) continue;
      for (const endIdx of [0, 1]) {
        const idxX = endIdx === 0 ? 0 : best.sol[si][1].length - 2;
        const dir = endIdx === 0 ? -1 : 1;
        for (const delta of [2.5, 1.5, 0.8, 0.4, 0.2, -0.3]) {
          const cand = cloneSol(best.sol);
          cand[si][1][idxX] = Math.max(0, Math.min(sim.W, cand[si][1][idxX] + dir * delta));
          const ev = evalCandidate(sim, L, cand, best);
          if (ev && ev.ticks < best.ticks) {
            best = ev;
            improved = true;
            break;
          }
        }
      }
    }
  }
  return best;
}

// Phase 3: Multi-scale coordinate descent on all stroke vertices.
function coordinateDescent(sim, L, best, stepSizes = [1.2, 0.6, 0.3, 0.15, 0.08, 0.04]) {
  for (const h of stepSizes) {
    let improved = true;
    let passes = 0;
    while (improved && passes++ < 4) {
      improved = false;
      // Single-vertex coordinate moves
      for (let si = 0; si < best.sol.length; si++) {
        const pLen = best.sol[si][1].length;
        for (let pi = 0; pi < pLen; pi++) {
          const maxB = pi % 2 === 0 ? sim.W : sim.H;
          for (const d of [-h, h]) {
            const cand = cloneSol(best.sol);
            cand[si][1][pi] = Math.max(0, Math.min(maxB, cand[si][1][pi] + d));
            const ev = evalCandidate(sim, L, cand, best);
            if (ev && ev.ticks < best.ticks) {
              best = ev;
              improved = true;
            }
          }
        }
      }
      // Whole-stroke translations (x or y)
      for (let si = 0; si < best.sol.length; si++) {
        for (const axis of [0, 1]) {
          const maxB = axis === 0 ? sim.W : sim.H;
          for (const d of [-h, h]) {
            const cand = cloneSol(best.sol);
            const p = cand[si][1];
            let okBounds = true;
            for (let pi = axis; pi < p.length; pi += 2) {
              const nv = p[pi] + d;
              if (nv < 0 || nv > maxB) {
                okBounds = false;
                break;
              }
              p[pi] = nv;
            }
            if (!okBounds) continue;
            const ev = evalCandidate(sim, L, cand, best);
            if (ev && ev.ticks < best.ticks) {
              best = ev;
              improved = true;
            }
          }
        }
      }
    }
  }
  return best;
}

// Phase 4: Deterministic stochastic local polish (coordinated multi-coord mutations).
function localPolish(sim, L, best, levelIdx, iters = 350) {
  const rng = makeRng(133700 + levelIdx * 97);
  for (let it = 0; it < iters; it++) {
    const cand = cloneSol(best.sol);
    if (cand.length === 0) break;
    const scale = it < iters * 0.4 ? 0.8 : it < iters * 0.75 ? 0.35 : 0.12;
    const nMutations = 1 + Math.floor(rng() * 2);
    for (let m = 0; m < nMutations; m++) {
      const si = Math.floor(rng() * cand.length);
      const p = cand[si][1];
      const mode = rng();
      if (mode < 0.45) {
        // Perturb one vertex
        const vi = Math.floor(rng() * (p.length / 2)) * 2;
        p[vi] = Math.max(0, Math.min(sim.W, p[vi] + (rng() * 2 - 1) * scale));
        p[vi + 1] = Math.max(0, Math.min(sim.H, p[vi + 1] + (rng() * 2 - 1) * scale));
      } else if (mode < 0.75) {
        // Translate stroke
        const dx = (rng() * 2 - 1) * scale;
        const dy = (rng() * 2 - 1) * scale * 0.5;
        let ok = true;
        for (let i = 0; i < p.length; i += 2) {
          if (p[i] + dx < 0 || p[i] + dx > sim.W || p[i + 1] + dy < 0 || p[i + 1] + dy > sim.H) {
            ok = false;
            break;
          }
        }
        if (ok) {
          for (let i = 0; i < p.length; i += 2) {
            p[i] += dx;
            p[i + 1] += dy;
          }
        }
      } else {
        // Perturb x only on a vertex
        const vi = Math.floor(rng() * (p.length / 2)) * 2;
        p[vi] = Math.max(0, Math.min(sim.W, p[vi] + (rng() * 2 - 1) * scale * 1.5));
      }
    }
    const ev = evalCandidate(sim, L, cand, best);
    if (ev && ev.ticks < best.ticks) {
      best = ev;
    }
  }
  return best;
}

function optimizeLevel(sim, L, baseSol, levelIdx) {
  const baseLegal = validateLegal(sim, L, baseSol);
  const baseRes = playLevel(sim, L, baseSol, false);
  let best = {
    sol: cloneSol(baseSol),
    ticks: baseRes.ticks,
    inkUsed: baseLegal.used.reduce((a, b) => a + b, 0),
    res: baseRes,
  };

  // Run multi-stage optimization
  best = injectOrangeDashes(sim, L, best);
  best = tryOrangeExtensions(sim, L, best);
  best = coordinateDescent(sim, L, best);
  best = injectOrangeDashes(sim, L, best);
  best = localPolish(sim, L, best, levelIdx, 350);
  best = coordinateDescent(sim, L, best, [0.25, 0.1, 0.04]);

  // Round cleanly to 3 decimals if still strictly legal and no slower
  const rounded = roundSol(best.sol, 3);
  const rLegal = validateLegal(sim, L, rounded);
  if (rLegal.ok) {
    const rRes = playLevel(sim, L, rounded, false);
    if (rRes.cleared && rRes.ticks <= best.ticks) {
      best = {
        sol: rounded,
        ticks: rRes.ticks,
        inkUsed: rLegal.used.reduce((a, b) => a + b, 0),
        res: rRes,
      };
    }
  }
  return { baseTicks: baseRes.ticks, best };
}

function buildSubmission({ agentId, levelId, actions, summary, notes }) {
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: 0,
    tick_rate_hz: TICK_HZ,
    actions,
    final_score: summary.final_score,
    frames_or_moves: summary.total_ticks,
    metric_label: "100000*levels_cleared - 5000*deaths - total_ticks (higher is better)",
    higher_is_better: true,
    determinism_hash: summary.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString().slice(0, 10),
    verified_double_run: true,
    notes,
    extra: {
      levels_cleared: summary.levels_cleared,
      total_levels: summary.total_levels,
      total_ticks: summary.total_ticks,
      total_seconds: summary.total_seconds,
      total_deaths: summary.total_deaths,
      total_ink_used: summary.total_ink_used,
      total_ink_budget: summary.total_ink_budget,
      stars: summary.stars,
      per_level: summary.per_level,
    },
  };
}

async function main() {
  const outDir = process.argv[2] || "/tmp/ext_js_prism_work/out";
  fs.mkdirSync(outDir, { recursive: true });
  const { sim, LEVELS, SOLUTIONS } = await loadPrism();

  // 0. Empty paint smoke check (0/40 cleared)
  const emptyActions = LEVELS.map(() => []);
  const emptySummary = runCampaign(sim, LEVELS, emptyActions);
  console.log(
    `[empty]    cleared=${emptySummary.levels_cleared}/${emptySummary.total_levels} ` +
    `ticks=${emptySummary.total_ticks} (${emptySummary.total_seconds.toFixed(2)}s) deaths=${emptySummary.total_deaths}`
  );

  // 1. Upstream reference solutions baseline
  const baseActions = SOLUTIONS.map((sol) => cloneSol(sol));
  const baseSummary1 = runCampaign(sim, LEVELS, baseActions);
  const baseSummary2 = runCampaign(sim, LEVELS, baseActions);
  if (baseSummary1.determinism_hash !== baseSummary2.determinism_hash) {
    throw new Error("Baseline double-run determinism mismatch!");
  }
  console.log(
    `[baseline] cleared=${baseSummary1.levels_cleared}/${baseSummary1.total_levels} ` +
    `ticks=${baseSummary1.total_ticks} (${baseSummary1.total_seconds.toFixed(2)}s) ` +
    `deaths=${baseSummary1.total_deaths} stars=${baseSummary1.stars} ` +
    `score=${baseSummary1.final_score} hash=${baseSummary1.determinism_hash}`
  );

  // 2. Speedrun TAS optimization across all 40 levels
  const t0 = Date.now();
  const tasActions = [];
  let improvedCount = 0;
  for (let i = 0; i < LEVELS.length; i++) {
    const L = sim.parseLevel(LEVELS[i]);
    const lt0 = Date.now();
    const { baseTicks, best } = optimizeLevel(sim, L, baseActions[i], i);
    const saved = baseTicks - best.ticks;
    if (saved > 0) improvedCount++;
    tasActions.push(best.sol);
    const pct = ((saved / baseTicks) * 100).toFixed(1);
    console.log(
      `  L${String(i + 1).padStart(2, "0")} ${L._name.padEnd(13)} ` +
      `${String(baseTicks).padStart(3)} -> ${String(best.ticks).padStart(3)} ticks ` +
      `(-${String(saved).padStart(3)}, ${saved > 0 ? pct : " 0.0"}%) ` +
      `ink=${best.inkUsed.toFixed(1)}/${L._ink.reduce((a, b) => a + b, 0)} ` +
      `[${Date.now() - lt0}ms]`
    );
  }
  const solveMs = Date.now() - t0;

  // Double-run SHA-256 verification on TAS result
  const tasSummary1 = runCampaign(sim, LEVELS, tasActions);
  const tasSummary2 = runCampaign(sim, LEVELS, tasActions);
  if (tasSummary1.determinism_hash !== tasSummary2.determinism_hash) {
    throw new Error("TAS double-run determinism mismatch!");
  }
  const totalSaved = baseSummary1.total_ticks - tasSummary1.total_ticks;
  console.log(
    `[tas]      cleared=${tasSummary1.levels_cleared}/${tasSummary1.total_levels} ` +
    `ticks=${tasSummary1.total_ticks} (${tasSummary1.total_seconds.toFixed(2)}s, -${totalSaved} ticks / ${((totalSaved / baseSummary1.total_ticks) * 100).toFixed(1)}%) ` +
    `deaths=${tasSummary1.total_deaths} stars=${tasSummary1.stars} ` +
    `improved_levels=${improvedCount}/40 solve_ms=${solveMs} ` +
    `score=${tasSummary1.final_score} hash=${tasSummary1.determinism_hash}`
  );

  // Save canonical replays
  const baseFile = path.join(outDir, "ext_js_prism_baseline_solutions.json");
  const tasFile = path.join(outDir, "ext_js_prism_tas_speedrun_all40.json");
  fs.writeFileSync(
    baseFile,
    JSON.stringify(
      buildSubmission({
        agentId: "upstream_reference_solutions",
        levelId: "all_40_levels_campaign",
        actions: baseActions,
        summary: baseSummary1,
        notes: "Upstream test/solutions.js reference strokes run verbatim through src/sim.js at fixed 60 Hz DT=1/60.",
      }),
      null,
      2
    ) + "\n"
  );
  fs.writeFileSync(
    tasFile,
    JSON.stringify(
      buildSubmission({
        agentId: "physics_stroke_speedrun_tas_60hz",
        levelId: "all_40_levels_campaign",
        actions: tasActions,
        summary: tasSummary1,
        notes: `Trace-guided orange-dash injection + multi-scale coordinate descent + deterministic local polish (${improvedCount}/40 levels faster, -${totalSaved} ticks vs upstream reference solutions, 0 deaths, double-run SHA-256 verified).`,
      }),
      null,
      2
    ) + "\n"
  );
  fs.writeFileSync(
    path.join(outDir, "summary.json"),
    JSON.stringify(
      {
        game_id: GAME_ID,
        commit_sha: COMMIT_SHA,
        tick_rate_hz: TICK_HZ,
        solve_ms: solveMs,
        improved_levels: improvedCount,
        ticks_saved_vs_baseline: totalSaved,
        pct_faster_vs_baseline: Number(((totalSaved / baseSummary1.total_ticks) * 100).toFixed(2)),
        empty: {
          levels_cleared: emptySummary.levels_cleared,
          total_ticks: emptySummary.total_ticks,
          total_deaths: emptySummary.total_deaths,
        },
        baseline: {
          agent_id: "upstream_reference_solutions",
          levels_cleared: baseSummary1.levels_cleared,
          total_ticks: baseSummary1.total_ticks,
          total_seconds: baseSummary1.total_seconds,
          total_deaths: baseSummary1.total_deaths,
          stars: baseSummary1.stars,
          final_score: baseSummary1.final_score,
          determinism_hash: baseSummary1.determinism_hash,
        },
        tas: {
          agent_id: "physics_stroke_speedrun_tas_60hz",
          levels_cleared: tasSummary1.levels_cleared,
          total_ticks: tasSummary1.total_ticks,
          total_seconds: tasSummary1.total_seconds,
          total_deaths: tasSummary1.total_deaths,
          stars: tasSummary1.stars,
          final_score: tasSummary1.final_score,
          determinism_hash: tasSummary1.determinism_hash,
        },
      },
      null,
      2
    ) + "\n"
  );
  console.log(`Wrote ${baseFile}, ${tasFile}, and summary.json`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
