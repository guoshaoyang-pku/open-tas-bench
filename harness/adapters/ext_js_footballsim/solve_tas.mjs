import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import {
  COMMIT_SHA,
  FORMATIONS,
  HALF_TICKS,
  TOTAL_TICKS,
  runMatch,
} from "./harness.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const RUNS_DIR = path.join(__dirname, "runs");
const SEEDS = [42, 99];
const FORMATION_NAMES = Object.keys(FORMATIONS);
const WORKER_COUNT = Math.min(8, Math.max(1, os.cpus().length));

function rankKey(r) {
  return [
    r.goal_diff,
    r.goals_for,
    r.our_shots.on,
    r.our_shots.total,
    -r.opp_shots.on,
    -r.subs_used,
  ];
}

function isBetter(a, b) {
  if (!b) return true;
  const ka = rankKey(a);
  const kb = rankKey(b);
  for (let i = 0; i < ka.length; i++) {
    if (ka[i] !== kb[i]) return ka[i] > kb[i];
  }
  return false;
}

if (!isMainThread) {
  const { tasks } = workerData;
  const out = [];
  for (const task of tasks) {
    const res = await runMatch({ seed: task.seed, actions: task.actions, halfTicks: HALF_TICKS });
    out.push({ id: task.id, actions: task.actions, label: task.label, res });
  }
  parentPort.postMessage(out);
} else {
  async function evalBatch(tasks) {
    if (tasks.length <= 2) {
      const out = [];
      for (const task of tasks) {
        const res = await runMatch({ seed: task.seed, actions: task.actions, halfTicks: HALF_TICKS });
        out.push({ id: task.id, actions: task.actions, label: task.label, res });
      }
      return out;
    }
    const nWorkers = Math.min(WORKER_COUNT, tasks.length);
    const chunks = Array.from({ length: nWorkers }, () => []);
    tasks.forEach((t, i) => chunks[i % nWorkers].push(t));
    const promises = chunks.map(
      (chunk) =>
        new Promise((resolve, reject) => {
          const w = new Worker(__filename, { workerData: { tasks: chunk } });
          w.on("message", resolve);
          w.on("error", reject);
          w.on("exit", (code) => {
            if (code !== 0) reject(new Error(`Worker exited with ${code}`));
          });
        })
    );
    return (await Promise.all(promises)).flat();
  }

  function buildReplayDoc({ seed, agentId, actions, res, notes }) {
    return {
      schema_version: "1.0",
      game_id: "ext_js_footballsim",
      commit_sha: COMMIT_SHA,
      level_id: "full_match_20k_this_vs_that",
      rng_seed: seed,
      tick_rate_hz: 100,
      actions,
      final_score: res.goal_diff,
      frames_or_moves: TOTAL_TICKS,
      metric_label: "goal_diff",
      higher_is_better: true,
      determinism_hash: res.determinism_hash,
      agent_id: agentId,
      verified_at: new Date().toISOString(),
      verified_double_run: true,
      notes,
      extra: {
        actions_sha256: res.actions_sha256,
        ko_team: res.ko_team,
        ht_score: res.ht_score,
        goals_for: res.goals_for,
        goals_against: res.goals_against,
        goal_diff: res.goal_diff,
        result: res.result,
        our_shots: res.our_shots,
        opp_shots: res.opp_shots,
        our_corners: res.our_corners,
        opp_corners: res.opp_corners,
        our_freekicks: res.our_freekicks,
        opp_freekicks: res.opp_freekicks,
        our_penalties: res.our_penalties,
        opp_penalties: res.opp_penalties,
        our_fouls: res.our_fouls,
        opp_fouls: res.opp_fouls,
        subs_used: res.subs_used,
        applied_subs: res.applied_subs,
        avg_fitness_end: res.avg_fitness_end,
        half_ticks: HALF_TICKS,
        total_ticks: TOTAL_TICKS,
      },
    };
  }

  async function verifyDoubleRun(seed, actions) {
    const r1 = await runMatch({ seed, actions, halfTicks: HALF_TICKS });
    const r2 = await runMatch({ seed, actions, halfTicks: HALF_TICKS });
    if (
      r1.determinism_hash !== r2.determinism_hash ||
      r1.actions_sha256 !== r2.actions_sha256 ||
      r1.goal_diff !== r2.goal_diff
    ) {
      throw new Error(`Determinism check failed for seed=${seed}!`);
    }
    return r1;
  }

  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const summary = [];

  for (const seed of SEEDS) {
    console.log(`\n=== SEED ${seed} ===`);
    const baseActions = ["t=0:formation:4-4-2"];
    const baseRes = await verifyDoubleRun(seed, baseActions);
    const basePath = path.join(RUNS_DIR, `ext_js_footballsim_baseline_seed${seed}.json`);
    fs.writeFileSync(
      basePath,
      JSON.stringify(
        buildReplayDoc({
          seed,
          agentId: "baseline_442_default",
          actions: baseActions,
          res: baseRes,
          notes: "Baseline: default team1.json (ThisTeam) 4-4-2 vs team2.json (ThatTeam), no halftime shifts, no tempo shouts, no substitutions.",
        }),
        null,
        2
      )
    );
    console.log(
      `Baseline: ${baseRes.goals_for}-${baseRes.goals_against} (diff=${baseRes.goal_diff}, shots=${baseRes.our_shots.on}/${baseRes.our_shots.total} vs ${baseRes.opp_shots.on}/${baseRes.opp_shots.total})`
    );

    // Stage 1: 16 starting formations x 2 kickoff tempos
    const s1Tasks = [];
    for (const f of FORMATION_NAMES) {
      s1Tasks.push({ id: `s1_${f}_def`, seed, label: `${f} (default)`, actions: [`t=0:formation:${f}`] });
      s1Tasks.push({
        id: `s1_${f}_att`,
        seed,
        label: `${f} (attack@0)`,
        actions: [`t=0:formation:${f}`, `t=0:tempo:attack`],
      });
    }
    const s1Res = await evalBatch(s1Tasks);
    s1Res.sort((a, b) => (isBetter(a.res, b.res) ? -1 : 1));
    console.log("Stage 1 top 5:");
    for (const item of s1Res.slice(0, 5)) {
      console.log(`  ${item.label}: ${item.res.goals_for}-${item.res.goals_against} (diff=${item.res.goal_diff}, shots=${item.res.our_shots.on}/${item.res.our_shots.total})`);
    }

    // Stage 2: Top 4 starting formations x halftime formations (subset + all top) x tempo schedules
    const top4 = s1Res.slice(0, 4);
    const s2Tasks = [];
    for (const base of top4) {
      for (const f2 of FORMATION_NAMES) {
        s2Tasks.push({
          id: `s2_${base.id}_ht_${f2}`,
          seed,
          label: `${base.label} -> HT:${f2}`,
          actions: [...base.actions, `t=${HALF_TICKS}:formation:${f2}`],
        });
      }
      // Also test mid-half tempo toggles with same formation
      for (const sched of [
        { name: "att_win", extra: [`t=2500:tempo:attack`, `t=5000:tempo:attack`, `t=7500:tempo:attack`, `t=10000:tempo:attack`, `t=12500:tempo:attack`, `t=15000:tempo:attack`, `t=17500:tempo:attack`] },
        { name: "def_h1_att_h2", extra: [`t=0:tempo:defend`, `t=2500:tempo:defend`, `t=5000:tempo:defend`, `t=10000:tempo:attack`, `t=12500:tempo:attack`, `t=15000:tempo:attack`] },
        { name: "att_h1_def_h2", extra: [`t=0:tempo:attack`, `t=5000:tempo:attack`, `t=10000:tempo:defend`, `t=15000:tempo:defend`] },
      ]) {
        s2Tasks.push({
          id: `s2_${base.id}_${sched.name}`,
          seed,
          label: `${base.label} + ${sched.name}`,
          actions: [...base.actions, ...sched.extra],
        });
      }
    }
    const s2Res = await evalBatch(s2Tasks);
    s2Res.sort((a, b) => (isBetter(a.res, b.res) ? -1 : 1));
    console.log("Stage 2 top 5:");
    for (const item of s2Res.slice(0, 5)) {
      console.log(`  ${item.label}: ${item.res.goals_for}-${item.res.goals_against} (diff=${item.res.goal_diff}, shots=${item.res.our_shots.on}/${item.res.our_shots.total})`);
    }

    // Stage 3: Top 3 from Stage 2 x legal substitutions (max 3 subs) & late formation shifts
    const top3 = s2Res.slice(0, 3);
    const s3Tasks = [];
    const subPlans = [
      { name: "sub_st_ht", extra: [`t=${HALF_TICKS}:sub:9`, `t=${HALF_TICKS}:sub:10`] },
      { name: "sub_mid_ht", extra: [`t=${HALF_TICKS}:sub:6`, `t=${HALF_TICKS}:sub:7`, `t=${HALF_TICKS}:sub:8`] },
      { name: "sub_st_cm_13k", extra: [`t=13000:sub:9`, `t=13000:sub:10`, `t=13000:sub:7`] },
      { name: "sub_def_12k", extra: [`t=12000:sub:2`, `t=12000:sub:3`, `t=12000:sub:6`] },
      { name: "shift_blitz_15k", extra: [`t=15000:formation:2-3-5-blitz`, `t=15000:tempo:attack`] },
      { name: "shift_low_15k", extra: [`t=15000:formation:5-4-1-compact`, `t=15000:tempo:defend`] },
      { name: "shift_press_5k", extra: [`t=5000:formation:4-4-2-press`, `t=5000:tempo:attack`] },
      { name: "shift_334_15k", extra: [`t=15000:formation:3-3-4`, `t=15000:tempo:attack`] },
      { name: "combo_st_blitz", extra: [`t=${HALF_TICKS}:sub:9`, `t=${HALF_TICKS}:sub:10`, `t=15000:formation:2-3-5-blitz`] },
      { name: "combo_def_low", extra: [`t=12000:sub:2`, `t=12000:sub:3`, `t=15000:formation:5-4-1-compact`] },
    ];
    for (const item of top3) {
      for (const sp of subPlans) {
        const merged = [...item.actions, ...sp.extra].sort((a, b) => {
          const ta = Number(a.split(":")[0].slice(2));
          const tb = Number(b.split(":")[0].slice(2));
          return ta - tb;
        });
        s3Tasks.push({
          id: `s3_${item.id}_${sp.name}`,
          seed,
          label: `${item.label} + ${sp.name}`,
          actions: merged,
        });
      }
    }
    const s3Res = await evalBatch(s3Tasks);
    const allBest = [...s1Res, ...s2Res, ...s3Res].sort((a, b) => (isBetter(a.res, b.res) ? -1 : 1));
    const winner = allBest[0];

    const tasRes = await verifyDoubleRun(seed, winner.actions);
    const tasPath = path.join(RUNS_DIR, `ext_js_footballsim_tas_seed${seed}.json`);
    fs.writeFileSync(
      tasPath,
      JSON.stringify(
        buildReplayDoc({
          seed,
          agentId: "tas_tactical_formation_sub_solver",
          actions: winner.actions,
          res: tasRes,
          notes: `TAS tactical search (${s1Tasks.length + s2Tasks.length + s3Tasks.length} candidates): ${winner.label}. Only legal formations, tempo shouts, and <=3 baseline-skill bench subs; zero stat/physics edits.`,
        }),
        null,
        2
      )
    );
    console.log(
      `TAS BEST: ${winner.label} -> ${tasRes.goals_for}-${tasRes.goals_against} (diff=${tasRes.goal_diff}, delta=${tasRes.goal_diff - baseRes.goal_diff >= 0 ? "+" : ""}${tasRes.goal_diff - baseRes.goal_diff}, shots=${tasRes.our_shots.on}/${tasRes.our_shots.total} vs ${tasRes.opp_shots.on}/${tasRes.opp_shots.total}, subs=${tasRes.subs_used})`
    );
    summary.push({
      seed,
      baseline: baseRes,
      tas: tasRes,
      tas_label: winner.label,
      tas_actions: winner.actions,
      candidates_evaluated: s1Tasks.length + s2Tasks.length + s3Tasks.length,
    });
  }

  fs.writeFileSync(path.join(RUNS_DIR, "summary.json"), JSON.stringify(summary, null, 2));
  console.log("\nDone! Summary written to runs/summary.json");
}
