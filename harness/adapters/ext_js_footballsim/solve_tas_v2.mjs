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
  MAX_SUBS,
  runMatch,
} from "./harness.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const RUNS_DIR = path.join(__dirname, "runs");
const SEEDS = [42, 99];
const FORMATION_NAMES = Object.keys(FORMATIONS);
const WORKER_COUNT = Math.min(
  Number(process.env.WORKERS || 48),
  Math.max(1, os.cpus().length)
);

const CORE_FORMATIONS = [
  "4-2-4-narrow",
  "2-4-4",
  "3-3-4",
  "2-3-5-blitz",
  "4-4-2-press",
  "4-4-2-low",
  "5-4-1-compact",
  "3-4-3",
  "4-3-3",
  "5-3-2",
  "3-5-2-press",
];

// Existing v1 winning sequences so v2 search is strictly seeded with v1 baselines
const V1_SEEDS = {
  42: [
    "t=0:formation:4-2-4-narrow",
    "t=0:tempo:attack",
    "t=10000:formation:2-4-4",
    "t=15000:formation:5-4-1-compact",
    "t=15000:tempo:defend",
  ],
  99: ["t=0:formation:2-4-4", "t=10000:formation:3-3-4"],
};

function sortActions(actions) {
  return [...actions].sort((a, b) => {
    const [taStr, ca] = a.split(":");
    const [tbStr, cb] = b.split(":");
    const ta = Number(taStr.slice(2));
    const tb = Number(tbStr.slice(2));
    if (ta !== tb) return ta - tb;
    const order = { formation: 0, swap: 1, sub: 2, tempo: 3 };
    return (order[ca] ?? 9) - (order[cb] ?? 9);
  });
}

function countSubs(actions) {
  return actions.filter((a) => a.includes(":sub:")).length;
}

function rankKey(r) {
  return [
    r.goal_diff,
    r.goals_for,
    r.our_shots.on,
    r.our_shots.total,
    -r.opp_shots.on,
    -r.opp_shots.total,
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

function dedupeTasks(tasks) {
  const seen = new Set();
  const out = [];
  for (const t of tasks) {
    const sorted = sortActions(t.actions);
    const key = sorted.join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...t, actions: sorted });
  }
  return out;
}

function pickDiverseTop(items, k, keyFn) {
  const out = [];
  const used = new Set();
  for (const it of items) {
    const dk = keyFn(it);
    if (used.has(dk)) continue;
    used.add(dk);
    out.push(it);
    if (out.length >= k) return out;
  }
  for (const it of items) {
    if (out.length >= k) break;
    if (!out.includes(it)) out.push(it);
  }
  return out;
}

function fmt(r) {
  return `${r.goals_for}-${r.goals_against} (diff=${r.goal_diff >= 0 ? "+" : ""}${r.goal_diff}, shots=${r.our_shots.on}/${r.our_shots.total} vs ${r.opp_shots.on}/${r.opp_shots.total}, subs=${r.subs_used}, fit=${r.avg_fitness_end})`;
}

if (!isMainThread) {
  const { tasks } = workerData;
  const out = [];
  for (const task of tasks) {
    const res = await runMatch({
      seed: task.seed,
      actions: task.actions,
      halfTicks: HALF_TICKS,
    });
    out.push({ id: task.id, actions: task.actions, label: task.label, res });
  }
  parentPort.postMessage(out);
} else {
  async function evalBatch(rawTasks) {
    const tasks = dedupeTasks(rawTasks);
    if (tasks.length === 0) return [];
    const t0 = Date.now();
    let results;
    if (tasks.length <= 2 || WORKER_COUNT <= 1) {
      results = [];
      for (const task of tasks) {
        const res = await runMatch({
          seed: task.seed,
          actions: task.actions,
          halfTicks: HALF_TICKS,
        });
        results.push({ id: task.id, actions: task.actions, label: task.label, res });
      }
    } else {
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
      results = (await Promise.all(promises)).flat();
    }
    const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`  evaluated ${tasks.length} unique candidates in ${elapsed}s (${WORKER_COUNT}w)`);
    return results;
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
    console.log(`\n================ SEED ${seed} (v2 deep tactical sweep) ================`);
    let totalEvaluated = 0;

    // Reference v1 result
    const v1Res = await runMatch({ seed, actions: V1_SEEDS[seed], halfTicks: HALF_TICKS });
    console.log(`v1 ref: ${fmt(v1Res)} | actions=${V1_SEEDS[seed].join(" ; ")}`);

    // Stage 1: 16 starting formations x 3 kickoff tempos
    const s1Tasks = [];
    for (const f of FORMATION_NAMES) {
      s1Tasks.push({ id: `s1_${f}_none`, seed, label: `${f} (default)`, actions: [`t=0:formation:${f}`] });
      s1Tasks.push({ id: `s1_${f}_att`, seed, label: `${f} (att@0)`, actions: [`t=0:formation:${f}`, `t=0:tempo:attack`] });
      s1Tasks.push({ id: `s1_${f}_def`, seed, label: `${f} (def@0)`, actions: [`t=0:formation:${f}`, `t=0:tempo:defend`] });
    }
    const s1Res = await evalBatch(s1Tasks);
    totalEvaluated += s1Res.length;
    s1Res.sort((a, b) => (isBetter(a.res, b.res) ? -1 : 1));
    console.log("Stage 1 top 5:");
    for (const item of s1Res.slice(0, 5)) console.log(`  ${item.label}: ${fmt(item.res)}`);

    const topS1 = pickDiverseTop(s1Res, 8, (x) => x.actions[0]);

    // Stage 2: HT formations + mid-H1 shifts + tempo bursts
    const s2Tasks = [
      { id: "v1_seed", seed, label: "v1_winner", actions: V1_SEEDS[seed] },
    ];
    for (const base of topS1) {
      for (const f2 of FORMATION_NAMES) {
        s2Tasks.push({
          id: `s2_${base.id}_ht_${f2}`,
          seed,
          label: `${base.label} -> HT:${f2}`,
          actions: [...base.actions, `t=${HALF_TICKS}:formation:${f2}`],
        });
      }
      // Tempo shout patterns
      for (const sched of [
        { name: "att_ht", extra: [`t=10000:tempo:attack`] },
        { name: "def_ht", extra: [`t=10000:tempo:defend`] },
        { name: "none_ht", extra: [`t=10000:tempo:none`] },
        { name: "att_q", extra: [`t=2500:tempo:attack`, `t=5000:tempo:attack`, `t=7500:tempo:attack`, `t=10000:tempo:attack`, `t=12500:tempo:attack`, `t=15000:tempo:attack`, `t=17500:tempo:attack`] },
        { name: "def_q", extra: [`t=2500:tempo:defend`, `t=5000:tempo:defend`, `t=7500:tempo:defend`, `t=10000:tempo:defend`, `t=12500:tempo:defend`, `t=15000:tempo:defend`, `t=17500:tempo:defend`] },
        { name: "def_h1_att_h2", extra: [`t=2500:tempo:defend`, `t=5000:tempo:defend`, `t=10000:tempo:attack`, `t=12500:tempo:attack`, `t=15000:tempo:attack`] },
        { name: "att_h1_def_h2", extra: [`t=2500:tempo:attack`, `t=5000:tempo:attack`, `t=10000:tempo:defend`, `t=15000:tempo:defend`] },
        { name: "att_late", extra: [`t=12500:tempo:attack`, `t=15000:tempo:attack`, `t=17500:tempo:attack`] },
      ]) {
        s2Tasks.push({
          id: `s2_${base.id}_${sched.name}`,
          seed,
          label: `${base.label} + ${sched.name}`,
          actions: [...base.actions, ...sched.extra],
        });
      }
    }
    // Mid-H1 shifts on top 4 starts
    for (const base of topS1.slice(0, 4)) {
      for (const tick of [2500, 5000, 7500]) {
        for (const f of CORE_FORMATIONS) {
          s2Tasks.push({
            id: `s2_${base.id}_t${tick}_${f}`,
            seed,
            label: `${base.label} -> ${tick}:${f}`,
            actions: [...base.actions, `t=${tick}:formation:${f}`],
          });
        }
      }
    }

    const s2Res = await evalBatch(s2Tasks);
    totalEvaluated += s2Res.length;
    const pool2 = [...s1Res, ...s2Res].sort((a, b) => (isBetter(a.res, b.res) ? -1 : 1));
    console.log("Stage 2 top 5:");
    for (const item of pool2.slice(0, 5)) console.log(`  ${item.label}: ${fmt(item.res)}`);

    const topS2 = pickDiverseTop(pool2, 10, (x) => {
      const fms = x.actions.filter((a) => a.includes(":formation:")).join(",");
      return fms;
    });

    // Stage 3: 2nd-half formation shifts + late tempo tweaks
    const s3Tasks = [];
    for (let idx = 0; idx < topS2.length; idx++) {
      const item = topS2[idx];
      const fList = idx < 4 ? FORMATION_NAMES : CORE_FORMATIONS;
      for (const tick of [12500, 15000, 17500]) {
        for (const f of fList) {
          s3Tasks.push({
            id: `s3_${item.id}_t${tick}_${f}`,
            seed,
            label: `${item.label} -> ${tick}:${f}`,
            actions: [...item.actions, `t=${tick}:formation:${f}`],
          });
        }
      }
      for (const tick of [10000, 12500, 15000, 17500]) {
        for (const mode of ["attack", "defend", "none"]) {
          s3Tasks.push({
            id: `s3_${item.id}_tmp_${tick}_${mode}`,
            seed,
            label: `${item.label} + ${mode}@${tick}`,
            actions: [...item.actions, `t=${tick}:tempo:${mode}`],
          });
        }
      }
      // Also test positional swap on top 4
      if (idx < 4) {
        for (const [i, j] of [
          [9, 10],
          [5, 8],
          [6, 7],
          [1, 4],
          [2, 3],
          [6, 9],
          [7, 10],
          [5, 9],
          [8, 10],
        ]) {
          s3Tasks.push({
            id: `s3_${item.id}_swap_${i}_${j}_0`,
            seed,
            label: `${item.label} + swap(${i},${j})@0`,
            actions: [...item.actions, `t=0:swap:${i}:${j}`],
          });
          s3Tasks.push({
            id: `s3_${item.id}_swap_${i}_${j}_ht`,
            seed,
            label: `${item.label} + swap(${i},${j})@HT`,
            actions: [...item.actions, `t=${HALF_TICKS}:swap:${i}:${j}`],
          });
        }
      }
    }

    const s3Res = await evalBatch(s3Tasks);
    totalEvaluated += s3Res.length;
    const pool3 = [...pool2, ...s3Res].sort((a, b) => (isBetter(a.res, b.res) ? -1 : 1));
    console.log("Stage 3 top 5:");
    for (const item of pool3.slice(0, 5)) console.log(`  ${item.label}: ${fmt(item.res)}`);

    // Stage 4: Fair bench substitution sweep (<= 3 subs total, fitness=100, baseline 20-tier skills)
    const topS3 = pickDiverseTop(pool3, 8, (x) => x.actions.join("|"));
    const s4Tasks = [];
    const subBundles = [
      { name: "sub_st_ht", extra: [`t=10000:sub:9`, `t=10000:sub:10`] },
      { name: "sub_st_12k", extra: [`t=12000:sub:9`, `t=12000:sub:10`] },
      { name: "sub_st_14k", extra: [`t=14000:sub:9`, `t=14000:sub:10`] },
      { name: "sub_st8910_ht", extra: [`t=10000:sub:8`, `t=10000:sub:9`, `t=10000:sub:10`] },
      { name: "sub_st7910_12k", extra: [`t=12000:sub:7`, `t=12000:sub:9`, `t=12000:sub:10`] },
      { name: "sub_st7910_15k", extra: [`t=15000:sub:7`, `t=15000:sub:9`, `t=15000:sub:10`] },
      { name: "sub_mid_ht", extra: [`t=10000:sub:6`, `t=10000:sub:7`, `t=10000:sub:8`] },
      { name: "sub_mid_13k", extra: [`t=13000:sub:5`, `t=13000:sub:6`, `t=13000:sub:7`] },
      { name: "sub_def_12k", extra: [`t=12000:sub:2`, `t=12000:sub:3`, `t=12000:sub:4`] },
      { name: "sub_def_15k", extra: [`t=15000:sub:1`, `t=15000:sub:2`, `t=15000:sub:3`] },
      { name: "sub_stag_att", extra: [`t=10000:sub:9`, `t=13000:sub:10`, `t=16000:sub:8`] },
      { name: "sub_stag_spine", extra: [`t=10000:sub:6`, `t=13000:sub:9`, `t=16000:sub:2`] },
      { name: "sub_early_att", extra: [`t=7500:sub:9`, `t=7500:sub:10`, `t=12500:sub:7`] },
      { name: "sub_early_spine", extra: [`t=8000:sub:6`, `t=11000:sub:9`, `t=14000:sub:10`] },
    ];
    for (const item of topS3) {
      if (countSubs(item.actions) > 0) continue;
      for (const b of subBundles) {
        s4Tasks.push({
          id: `s4_${item.id}_${b.name}`,
          seed,
          label: `${item.label} + ${b.name}`,
          actions: [...item.actions, ...b.extra],
        });
      }
    }
    const s4Res = await evalBatch(s4Tasks);
    totalEvaluated += s4Res.length;
    let pool4 = [...pool3, ...s4Res].sort((a, b) => (isBetter(a.res, b.res) ? -1 : 1));
    console.log("Stage 4a (bundle subs) top 5:");
    for (const item of pool4.slice(0, 5)) console.log(`  ${item.label}: ${fmt(item.res)}`);

    // Stage 4b: Greedy single-sub refinement up to MAX_SUBS=3 on top 2 zero-sub lines
    const greedySeeds = pickDiverseTop(
      pool3.filter((x) => countSubs(x.actions) === 0),
      2,
      (x) => x.actions.join("|")
    );
    const subTicks = [7500, 10000, 12500, 15000, 17500];
    for (const gSeed of greedySeeds) {
      let current = gSeed;
      for (let round = 1; round <= MAX_SUBS; round++) {
        const gTasks = [];
        for (const tick of subTicks) {
          for (let slot = 1; slot <= 10; slot++) {
            gTasks.push({
              id: `g_${gSeed.id}_r${round}_t${tick}_s${slot}`,
              seed,
              label: `${current.label} + sub(${slot}@${tick})`,
              actions: [...current.actions, `t=${tick}:sub:${slot}`],
            });
          }
        }
        const gRes = await evalBatch(gTasks);
        totalEvaluated += gRes.length;
        gRes.sort((a, b) => (isBetter(a.res, b.res) ? -1 : 1));
        const bestG = gRes[0];
        pool4.push(...gRes);
        if (bestG && isBetter(bestG.res, current.res)) {
          console.log(`  Greedy sub round ${round} improved: ${fmt(current.res)} -> ${fmt(bestG.res)} (${bestG.label})`);
          current = bestG;
        } else {
          break;
        }
      }
    }

    pool4.sort((a, b) => (isBetter(a.res, b.res) ? -1 : 1));
    const winner = pool4[0];

    // Stage 4c: Fine late-game polish on overall winner (check nearby ticks & swaps/tempos)
    const polishTasks = [];
    for (const tick of [1000, 2000, 4000, 6000, 8000, 11000, 13000, 14000, 16000, 18000]) {
      for (const mode of ["attack", "defend", "none"]) {
        polishTasks.push({
          id: `pol_tmp_${tick}_${mode}`,
          seed,
          label: `${winner.label} + ${mode}@${tick}`,
          actions: [...winner.actions, `t=${tick}:tempo:${mode}`],
        });
      }
    }
    for (const tick of [6000, 8000, 11000, 14000, 16000, 18000]) {
      for (const f of ["2-3-5-blitz", "3-3-4", "4-2-4-narrow", "2-4-4", "5-4-1-compact", "4-4-2-low", "4-4-2-press"]) {
        polishTasks.push({
          id: `pol_fm_${tick}_${f}`,
          seed,
          label: `${winner.label} + ${f}@${tick}`,
          actions: [...winner.actions, `t=${tick}:formation:${f}`],
        });
      }
    }
    const polRes = await evalBatch(polishTasks);
    totalEvaluated += polRes.length;
    const finalWinner = [winner, ...polRes].sort((a, b) => (isBetter(a.res, b.res) ? -1 : 1))[0];

    const sortedWinnerActions = sortActions(finalWinner.actions);
    const tasRes = await verifyDoubleRun(seed, sortedWinnerActions);
    const tasPath = path.join(RUNS_DIR, `ext_js_footballsim_tas_v2_seed${seed}.json`);
    const deltaVsV1 = tasRes.goal_diff - v1Res.goal_diff;
    fs.writeFileSync(
      tasPath,
      JSON.stringify(
        buildReplayDoc({
          seed,
          agentId: "tas_v2_deep_tactical_solver",
          actions: sortedWinnerActions,
          res: tasRes,
          notes: `TAS v2 deep tactical sweep (${totalEvaluated} unique candidates on pro5kvrdma2, ${WORKER_COUNT}w): ${finalWinner.label}. Delta vs v1: ${deltaVsV1 >= 0 ? "+" : ""}${deltaVsV1}. Legal formations, tempo shouts, swaps, and <=3 baseline-skill bench subs only; zero stat/physics edits.`,
        }),
        null,
        2
      )
    );
    console.log(
      `>>> SEED ${seed} V2 WINNER: ${fmt(tasRes)} (delta vs v1: ${deltaVsV1 >= 0 ? "+" : ""}${deltaVsV1}, evaluated=${totalEvaluated})`
    );
    console.log(`    actions: ${JSON.stringify(sortedWinnerActions)}`);
    console.log(`    hash: ${tasRes.determinism_hash}`);
    console.log(`    actions_sha256: ${tasRes.actions_sha256}`);

    summary.push({
      seed,
      v1: v1Res,
      v2: tasRes,
      delta_vs_v1: deltaVsV1,
      tas_label: finalWinner.label,
      tas_actions: sortedWinnerActions,
      candidates_evaluated: totalEvaluated,
      replay_file: `ext_js_footballsim_tas_v2_seed${seed}.json`,
    });
  }

  fs.writeFileSync(path.join(RUNS_DIR, "summary_v2.json"), JSON.stringify(summary, null, 2));
  console.log("\nDone! Summary written to runs/summary_v2.json");
}
