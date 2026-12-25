import fs from "node:fs";
import path from "node:path";
import { ROPE_CUT_LEVELS } from "./upstream/src/rope-cut.levels.ts";
import { PIN_RESCUE_LEVELS } from "./upstream/src/pin-rescue.levels.ts";
import { newRopeGame } from "./upstream/src/rope-cut.ts";
import {
  buildReplayRecord,
  GAME_ID,
  SCENARIOS,
  simulatePinRescueSequential,
  simulatePinRescueTimed,
  simulateRopeCut,
} from "./adapter.mjs";

const outDir = process.argv[2] || path.resolve("./out");
fs.mkdirSync(outDir, { recursive: true });
const runsDir = path.join(outDir, "runs");
fs.mkdirSync(runsDir, { recursive: true });

function searchRopeCut(levelIndex, baseSol) {
  const level = ROPE_CUT_LEVELS[levelIndex];
  const probe = newRopeGame(level);
  const linkCounts = probe.ropes.map((r) => r.links.length);

  let evals = 0;
  let bestPlan = baseSol.map((c) => ({ ...c }));
  let bestRes = simulateRopeCut(levelIndex, bestPlan);
  evals += 1;

  const tryPlan = (plan) => {
    const bound = bestRes.solved ? bestRes.ticks : 600;
    const res = simulateRopeCut(levelIndex, plan, bound);
    evals += 1;
    if (res.solved && (!bestRes.solved || res.ticks < bestRes.ticks)) {
      bestRes = res;
      bestPlan = plan.map((c) => ({ ...c }));
      return true;
    }
    return false;
  };

  // Phase 1: Coordinate timing sweep (coarse then fine) across cut steps.
  for (let pass = 0; pass < 3; pass += 1) {
    let improved = false;
    for (let i = 0; i < bestPlan.length; i += 1) {
      const origAt = bestPlan[i].at;
      const minAt = i === 0 ? 0 : Math.max(0, bestPlan[i - 1].at);
      const maxAt = Math.min(origAt + 35, 220);
      const step = pass === 0 ? 4 : 1;
      for (let t = minAt; t <= maxAt; t += step) {
        if (t === origAt) continue;
        const cand = bestPlan.map((c, idx) => (idx === i ? { ...c, at: t } : { ...c }));
        if (tryPlan(cand)) improved = true;
      }
      // Phase 2: Link-index optimization at the current cut step.
      const ropeIdx = bestPlan[i].rope;
      const nLinks = linkCounts[ropeIdx];
      for (let l = 0; l < nLinks; l += 1) {
        if (l === bestPlan[i].link) continue;
        const cand = bestPlan.map((c, idx) => (idx === i ? { ...c, link: l } : { ...c }));
        if (tryPlan(cand)) improved = true;
      }
    }
    // Phase 3: Joint delta sweep on last two cuts (captures pendulum release phase).
    if (bestPlan.length >= 2) {
      const a = bestPlan.length - 2;
      const b = bestPlan.length - 1;
      const baseA = bestPlan[a].at;
      const baseB = bestPlan[b].at;
      for (let da = -12; da <= 12; da += 2) {
        for (let db = -16; db <= 16; db += 2) {
          const tA = Math.max(0, baseA + da);
          const tB = Math.max(tA, baseB + db);
          if (tA === baseA && tB === baseB) continue;
          const cand = bestPlan.map((c, idx) =>
            idx === a ? { ...c, at: tA } : idx === b ? { ...c, at: tB } : { ...c },
          );
          if (tryPlan(cand)) improved = true;
        }
      }
    }
    // Phase 4: Fine 1-tick joint polish around best timing.
    if (bestPlan.length >= 2) {
      const base = bestPlan.map((c) => c.at);
      for (let i = 0; i < bestPlan.length; i += 1) {
        for (let dt = -6; dt <= 6; dt += 1) {
          if (dt === 0) continue;
          const t = Math.max(0, base[i] + dt);
          const cand = bestPlan.map((c, idx) => (idx === i ? { ...c, at: t } : { ...c }));
          if (tryPlan(cand)) improved = true;
        }
      }
    }
    if (!improved && pass >= 1) break;
  }

  return { bestPlan, bestRes, evals };
}

function searchPinRescue(levelIndex, baseExecuted, baseTicks) {
  let evals = 0;
  let bestPlan = baseExecuted.map((p) => ({ at: p.at, pin: p.pin }));
  let bestRes = simulatePinRescueTimed(levelIndex, bestPlan, baseTicks + 60);
  evals += 1;

  const tryPlan = (plan) => {
    const bound = bestRes.solved ? bestRes.ticks : baseTicks + 60;
    const res = simulatePinRescueTimed(levelIndex, plan, bound);
    evals += 1;
    if (res.solved && (!bestRes.solved || res.ticks < bestRes.ticks)) {
      bestRes = res;
      bestPlan = plan.map((p) => ({ ...p }));
      return true;
    }
    return false;
  };

  // Phase 1: Pull first pin at tick 0 if not already, then binary/coarse pull each subsequent pin earlier.
  for (let i = 0; i < bestPlan.length; i += 1) {
    let lo = 0;
    let hi = bestPlan[i].at;
    // Try extreme early pull first.
    const zeroCand = bestPlan.map((p, idx) => (idx === i ? { ...p, at: 0 } : { ...p }));
    if (tryPlan(zeroCand)) continue;

    // Coarse backward sweep from current tick down to 0.
    for (let t = hi - 10; t >= 0; t -= 10) {
      const cand = bestPlan.map((p, idx) => (idx === i ? { ...p, at: t } : { ...p }));
      tryPlan(cand);
    }
    // Fine 1-tick polish around current best for pin i.
    const cur = bestPlan[i].at;
    for (let t = Math.max(lo, cur - 12); t <= Math.min(hi, cur + 12); t += 1) {
      if (t === cur) continue;
      const cand = bestPlan.map((p, idx) => (idx === i ? { ...p, at: t } : { ...p }));
      tryPlan(cand);
    }
  }

  // Phase 2: Joint offset sweep (shifting all downstream pins together earlier).
  if (bestPlan.length >= 2) {
    for (let pass = 0; pass < 3; pass += 1) {
      let improved = false;
      for (let i = 0; i < bestPlan.length; i += 1) {
        const cur = bestPlan[i].at;
        for (let t = Math.max(0, cur - 24); t < cur; t += 2) {
          const cand = bestPlan.map((p, idx) => (idx === i ? { ...p, at: t } : { ...p }));
          if (tryPlan(cand)) improved = true;
        }
        // Fine 1-tick backward step
        while (bestPlan[i].at > 0) {
          const cand = bestPlan.map((p, idx) =>
            idx === i ? { ...p, at: bestPlan[i].at - 1 } : { ...p },
          );
          if (tryPlan(cand)) {
            improved = true;
          } else {
            break;
          }
        }
      }
      if (!improved) break;
    }
  }

  // Phase 3: Check simultaneous/reversed pin-order shortcuts for 2-3 pin levels.
  if (bestPlan.length === 2) {
    for (let dt = -40; dt <= 40; dt += 4) {
      const t0 = Math.max(0, bestPlan[0].at + dt);
      const t1 = Math.max(0, bestPlan[1].at + dt);
      const cand = [
        { at: t0, pin: bestPlan[0].pin },
        { at: t1, pin: bestPlan[1].pin },
      ];
      tryPlan(cand);
    }
  }

  return { bestPlan, bestRes, evals };
}

const summary = [];
let totalRuns = 0;
let doubleRunMatches = 0;

for (const sc of SCENARIOS) {
  console.log(`\n=== ${sc.level_id}: ${sc.label} ===`);
  let baseRun1, baseRun2, tasRun1, tasRun2, evals;

  if (sc.kind === "rope_cut") {
    const level = ROPE_CUT_LEVELS[sc.index];
    baseRun1 = simulateRopeCut(sc.index, level.solution);
    baseRun2 = simulateRopeCut(sc.index, level.solution);
    const search = searchRopeCut(sc.index, level.solution);
    tasRun1 = simulateRopeCut(sc.index, search.bestPlan);
    tasRun2 = simulateRopeCut(sc.index, search.bestPlan);
    evals = search.evals;
  } else {
    const level = PIN_RESCUE_LEVELS[sc.index];
    baseRun1 = simulatePinRescueSequential(sc.index, level.solution);
    baseRun2 = simulatePinRescueSequential(sc.index, level.solution);
    const search = searchPinRescue(sc.index, baseRun1.executed, baseRun1.ticks);
    tasRun1 = simulatePinRescueTimed(sc.index, search.bestPlan, Math.max(baseRun1.ticks, search.bestRes.ticks) + 60);
    tasRun2 = simulatePinRescueTimed(sc.index, search.bestPlan, Math.max(baseRun1.ticks, search.bestRes.ticks) + 60);
    evals = search.evals;
  }

  const baseRec = buildReplayRecord({
    scenario: sc,
    agentId: "baseline_authored",
    agentTier: "baseline",
    run1: baseRun1,
    run2: baseRun2,
    evals: 1,
  });
  const tasRec = buildReplayRecord({
    scenario: sc,
    agentId: "tas_timing_search",
    agentTier: "tas_optimal",
    run1: tasRun1,
    run2: tasRun2,
    evals,
    extraMeta: {
      baseline_ticks: baseRun1.ticks,
      ticks_saved: baseRun1.ticks - tasRun1.ticks,
      speedup_pct: baseRun1.ticks > 0 ? Number((((baseRun1.ticks - tasRun1.ticks) / baseRun1.ticks) * 100).toFixed(2)) : 0,
    },
  });

  const baseFile = `${GAME_ID}_${sc.level_id}_baseline_authored.json`;
  const tasFile = `${GAME_ID}_${sc.level_id}_tas_timing_search.json`;
  fs.writeFileSync(path.join(runsDir, baseFile), JSON.stringify(baseRec));
  fs.writeFileSync(path.join(runsDir, tasFile), JSON.stringify(tasRec));

  totalRuns += 2;
  if (baseRec.verified_double_run) doubleRunMatches += 1;
  if (tasRec.verified_double_run) doubleRunMatches += 1;

  console.log(
    `  baseline: solved=${baseRec.solved} ticks=${baseRec.final_score} actions=${baseRec.actions.length} match=${baseRec.verified_double_run} hash=${baseRec.determinism_hash.slice(0, 18)}`,
  );
  console.log(
    `  tas:      solved=${tasRec.solved} ticks=${tasRec.final_score} actions=${tasRec.actions.length} saved=${baseRec.final_score - tasRec.final_score} (${tasRec.extra.speedup_pct}%) evals=${evals} match=${tasRec.verified_double_run} hash=${tasRec.determinism_hash.slice(0, 18)}`,
  );

  summary.push({
    level_id: sc.level_id,
    subgame: sc.kind,
    label: sc.label,
    baseline_file: baseFile,
    baseline_solved: baseRec.solved,
    baseline_ticks: baseRec.final_score,
    baseline_sim_ms: baseRec.extra.total_sim_ms,
    baseline_actions: baseRec.actions,
    baseline_hash: baseRec.determinism_hash,
    baseline_actions_sha256: baseRec.extra.actions_sha256,
    baseline_state_sha256: baseRec.extra.state_sha256,
    baseline_double_run: baseRec.verified_double_run,
    tas_file: tasFile,
    tas_solved: tasRec.solved,
    tas_ticks: tasRec.final_score,
    tas_sim_ms: tasRec.extra.total_sim_ms,
    tas_actions: tasRec.actions,
    tas_evals: evals,
    tas_hash: tasRec.determinism_hash,
    tas_actions_sha256: tasRec.extra.actions_sha256,
    tas_state_sha256: tasRec.extra.state_sha256,
    tas_double_run: tasRec.verified_double_run,
    ticks_saved: baseRec.final_score - tasRec.final_score,
    speedup_pct: tasRec.extra.speedup_pct,
  });
}

const report = {
  game_id: GAME_ID,
  total_scenarios: SCENARIOS.length,
  total_runs: totalRuns,
  double_run_matches: doubleRunMatches,
  generated_at: new Date().toISOString(),
  scenarios: summary,
};
fs.writeFileSync(path.join(outDir, "summary.json"), JSON.stringify(report, null, 2));
console.log(`\nDONE: ${totalRuns} runs, ${doubleRunMatches}/${totalRuns} double-run matches.`);
