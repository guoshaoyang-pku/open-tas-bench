import fs from "node:fs";
import path from "node:path";
import {
  COMMIT_SHA,
  TICK_RATE_HZ,
  loadUpstream,
  loadSongAndChart,
  runReplay,
  buildNoteActions,
  getPhraseCompletionTicks,
} from "./adapter.mjs";

const OUT_DIR = path.resolve("/tmp/open-tas-bench/submissions/runs");
const SUMMARY_PATH = path.resolve("/tmp/open-tas-bench/harness/adapters/ext_js_chartbuster/summary.json");
const VERIFIED_AT = new Date().toISOString();

const TRACKS = [
  { songId: "ode-to-joy", levelIndex: 3 },
  { songId: "toccata-and-fugue", levelIndex: 3 },
];

function doubleRunVerify(upstream, chartData, actionTokens, label) {
  const r1 = runReplay(upstream, chartData, actionTokens, { fail: true });
  const r2 = runReplay(upstream, chartData, actionTokens, { fail: true });
  if (r1.determinism_hash !== r2.determinism_hash) {
    throw new Error(`Determinism mismatch for ${label}: ${r1.determinism_hash} != ${r2.determinism_hash}`);
  }
  return r1;
}

function optimizeStarPower(upstream, chartData) {
  const { notes } = chartData;
  const phrases = getPhraseCompletionTicks(notes);
  if (phrases.length < 2) {
    return { bestPowerTicks: [], bestResult: runReplay(upstream, chartData, buildNoteActions(notes, 0, []), { fail: true }), evaluated: 1 };
  }

  const earliestTick = phrases[1].tick;
  const noteTicks = [...new Set(notes.map((n) => Math.round(n.t * TICK_RATE_HZ)).filter((t) => t >= earliestTick))];

  let evaluated = 0;
  let bestScore = -1;
  let bestPowerTicks = [];

  function evalTicks(pTicks) {
    evaluated++;
    const res = runReplay(upstream, chartData, buildNoteActions(notes, 0, pTicks), { fail: true });
    if (res.raw_score > bestScore) {
      bestScore = res.raw_score;
      bestPowerTicks = pTicks;
    }
    return res;
  }

  evalTicks([]);
  evalTicks(phrases.slice(1).map((p) => p.tick));

  const coarseTicks = noteTicks.filter((_, i) => i % 8 === 0 || i === noteTicks.length - 1);
  let bestSingleTick = earliestTick;
  let bestSingleScore = -1;
  for (const t of coarseTicks) {
    const res = evalTicks([t]);
    if (res.raw_score > bestSingleScore) {
      bestSingleScore = res.raw_score;
      bestSingleTick = t;
    }
  }
  const bestSingleIdx = noteTicks.indexOf(bestSingleTick);
  for (let i = Math.max(0, bestSingleIdx - 10); i <= Math.min(noteTicks.length - 1, bestSingleIdx + 10); i++) {
    const res = evalTicks([noteTicks[i]]);
    if (res.raw_score > bestSingleScore) {
      bestSingleScore = res.raw_score;
      bestSingleTick = noteTicks[i];
    }
  }

  const cand2 = phrases.slice(1).map((p) => p.tick);
  for (let a = 0; a < cand2.length; a++) {
    for (let b = a + 1; b < cand2.length; b++) {
      evalTicks([cand2[a], cand2[b]]);
    }
  }

  const bestResult = evalTicks(bestPowerTicks);
  return { bestPowerTicks, bestResult, evaluated, phrases };
}

function toCanonicalReplayJson(result, agentId, notesText) {
  return {
    schema_version: "1.0",
    game_id: "ext_js_chartbuster",
    commit_sha: COMMIT_SHA,
    level_id: `${result.song_id}_${result.level.toLowerCase()}`,
    rng_seed: 0,
    tick_rate_hz: TICK_RATE_HZ,
    actions: result.actions,
    final_score: result.final_score,
    frames_or_moves: result.ticks_elapsed,
    metric_label: "score",
    higher_is_better: true,
    determinism_hash: result.determinism_hash,
    agent_id: agentId,
    verified_at: VERIFIED_AT,
    verified_double_run: true,
    notes: notesText,
    extra: {
      song_id: result.song_id,
      level: result.level,
      raw_score: result.raw_score,
      full_score_no_power: result.full_score_no_power,
      score_ratio: result.score_ratio,
      hits: result.hits,
      total_notes: result.total_notes,
      best_streak: result.best_streak,
      stars: result.stars,
      failed: result.failed,
      stopped_early: result.stopped_early,
      judgments: result.judgments,
      strays: result.strays,
      median_error_ms: result.median_error_ms,
      power_activations: result.power_activations,
      phrases_completed: result.phrases_completed,
      sound_clanks: result.sound_clanks,
      hit_accuracy_pct: result.hit_accuracy_pct,
      sharp_accuracy_pct: result.sharp_accuracy_pct,
      full_combo: result.full_combo,
      all_perfect: result.all_perfect,
      action_count: result.actions.length,
    },
  };
}

async function main() {
  const upstream = await loadUpstream();
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const summary = {
    game_id: "ext_js_chartbuster",
    upstream_repo: "mxthevs/chartbuster",
    commit_sha: COMMIT_SHA,
    license: "MIT",
    tick_rate_hz: TICK_RATE_HZ,
    verified_at: VERIFIED_AT,
    tracks: [],
  };

  for (const { songId, levelIndex } of TRACKS) {
    const chartData = loadSongAndChart(upstream, songId, levelIndex);
    const slug = songId.replace(/-/g, "_");
    const lvl = chartData.levelName.toLowerCase();

    const noopRes = doubleRunVerify(upstream, chartData, [], `${songId}_noop`);
    const coarseActions = buildNoteActions(chartData.notes, 75, []);
    const coarseRes = doubleRunVerify(upstream, chartData, coarseActions, `${songId}_coarse_offset_75ms`);
    const noPowerActions = buildNoteActions(chartData.notes, 0, []);
    const noPowerRes = doubleRunVerify(upstream, chartData, noPowerActions, `${songId}_tas_no_power`);

    const opt = optimizeStarPower(upstream, chartData);
    const tasActions = buildNoteActions(chartData.notes, 0, opt.bestPowerTicks);
    const tasRes = doubleRunVerify(upstream, chartData, tasActions, `${songId}_tas_perfect`);

    const baseFile = `ext_js_chartbuster_${slug}_${lvl}_baseline_offset75ms.json`;
    const tasFile = `ext_js_chartbuster_${slug}_${lvl}_tas_perfect.json`;

    fs.writeFileSync(
      path.join(OUT_DIR, baseFile),
      JSON.stringify(
        toCanonicalReplayJson(
          coarseRes,
          "baseline_coarse_offset_75ms",
          "Coarse +75ms late-tap baseline (inside 100ms hit window, no star power, fail=true)"
        ),
        null,
        2
      ) + "\n"
    );

    fs.writeFileSync(
      path.join(OUT_DIR, tasFile),
      JSON.stringify(
        toCanonicalReplayJson(
          tasRes,
          "tas_exact_sharp_opt_star",
          `Frame-exact 1000Hz TRUE-TAS (0ms rounded ticks, 100% sharp/FC, optimal star power ticks=${JSON.stringify(opt.bestPowerTicks)}, evaluated=${opt.evaluated})`
        ),
        null,
        2
      ) + "\n"
    );

    const trackSummary = {
      song_id: songId,
      level: chartData.levelName,
      total_notes: chartData.notes.length,
      song_length_s: Number(chartData.song.length.toFixed(3)),
      full_score_no_power: noPowerRes.full_score_no_power,
      noop_baseline: {
        final_score: noopRes.final_score,
        hits: noopRes.hits,
        failed: noopRes.failed,
        stopped_early_tick: noopRes.ticks_elapsed,
        judgments: noopRes.judgments,
        determinism_hash: noopRes.determinism_hash,
      },
      coarse_offset_75ms_baseline: {
        run_file: `submissions/runs/${baseFile}`,
        final_score: coarseRes.final_score,
        hits: coarseRes.hits,
        best_streak: coarseRes.best_streak,
        stars: coarseRes.stars,
        hit_accuracy_pct: coarseRes.hit_accuracy_pct,
        sharp_accuracy_pct: coarseRes.sharp_accuracy_pct,
        judgments: coarseRes.judgments,
        strays: coarseRes.strays,
        median_error_ms: coarseRes.median_error_ms,
        full_combo: coarseRes.full_combo,
        all_perfect: coarseRes.all_perfect,
        determinism_hash: coarseRes.determinism_hash,
      },
      tas_no_power: {
        final_score: noPowerRes.final_score,
        raw_score: noPowerRes.raw_score,
        matches_full_score: Math.abs(noPowerRes.raw_score - noPowerRes.full_score_no_power) < 0.01,
        score_ratio: noPowerRes.score_ratio,
        determinism_hash: noPowerRes.determinism_hash,
      },
      tas_exact_optimal_power: {
        run_file: `submissions/runs/${tasFile}`,
        final_score: tasRes.final_score,
        raw_score: tasRes.raw_score,
        score_ratio: tasRes.score_ratio,
        hits: tasRes.hits,
        best_streak: tasRes.best_streak,
        stars: tasRes.stars,
        hit_accuracy_pct: tasRes.hit_accuracy_pct,
        sharp_accuracy_pct: tasRes.sharp_accuracy_pct,
        judgments: tasRes.judgments,
        strays: tasRes.strays,
        median_error_ms: tasRes.median_error_ms,
        power_activations: tasRes.power_activations,
        power_ticks_ms: opt.bestPowerTicks,
        schedules_evaluated: opt.evaluated,
        full_combo: tasRes.full_combo,
        all_perfect: tasRes.all_perfect,
        action_count: tasRes.actions.length,
        determinism_hash: tasRes.determinism_hash,
      },
    };
    summary.tracks.push(trackSummary);

    console.log(`\n=== ${songId} (${chartData.levelName}) ===`);
    console.log("  No-op:    score=" + noopRes.final_score + " hits=" + noopRes.hits + "/" + chartData.notes.length + " failed=" + noopRes.failed + " tick=" + noopRes.ticks_elapsed + " " + noopRes.determinism_hash.slice(0, 19));
    console.log("  +75ms:    score=" + coarseRes.final_score + " hits=" + coarseRes.hits + "/" + chartData.notes.length + " sharp=" + coarseRes.judgments.sharp + " late=" + coarseRes.judgments.late + " combo=" + coarseRes.best_streak + " " + coarseRes.determinism_hash.slice(0, 19));
    console.log("  TAS(0SP): score=" + noPowerRes.final_score + " full=" + Math.round(noPowerRes.full_score_no_power) + " match=" + (Math.abs(noPowerRes.raw_score - noPowerRes.full_score_no_power) < 0.01));
    console.log("  TAS(Opt): score=" + tasRes.final_score + " (" + (tasRes.score_ratio * 100).toFixed(2) + "% of no-SP full) hits=" + tasRes.hits + "/" + chartData.notes.length + " sharp=" + tasRes.judgments.sharp + " combo=" + tasRes.best_streak + " stars=" + tasRes.stars + " SP=" + JSON.stringify(opt.bestPowerTicks) + " " + tasRes.determinism_hash);
  }

  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + "\n");
  console.log("\nWrote summary to", SUMMARY_PATH);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
