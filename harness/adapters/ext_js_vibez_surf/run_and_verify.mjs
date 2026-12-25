import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  COMMIT_SHA,
  COMMIT_SHA_FULL,
  TICK_RATE_HZ,
  TRACK_CONFIGS,
  buildScenario,
  runReplay,
} from "./adapter.mjs";
import {
  solveBaselineNoop,
  solveBaselineReactive,
  solveTasOptimal,
} from "./solver.mjs";

const REPO_ROOT = "/tmp/open-tas-bench";
const RUNS_DIR = path.join(REPO_ROOT, "submissions", "runs");
const SUMMARY_PATH = path.join(REPO_ROOT, "harness", "adapters", GAME_ID, "summary.json");

const TRACKS = Object.keys(TRACK_CONFIGS);
const SEEDS = [42, 99];
const AGENTS = [
  { id: "baseline_noop", solve: solveBaselineNoop },
  { id: "baseline_reactive", solve: solveBaselineReactive },
  { id: "tas_optimal", solve: solveTasOptimal },
];

fs.mkdirSync(RUNS_DIR, { recursive: true });

const verifiedAt = new Date().toISOString();
const results = [];
let allVerified = true;

for (const trackId of TRACKS) {
  for (const seed of SEEDS) {
    const scenario = buildScenario(trackId, seed);
    console.log(
      `\n=== ${trackId} seed${seed} | chunks=${scenario.chunkCount} low=${scenario.lowBeatsCount} high=${scenario.highBeatsCount} blocks=${scenario.blocks.totalCount} maxScore=${scenario.maxPossibleScore} ===`
    );

    for (const agent of AGENTS) {
      const actions = agent.solve(scenario);

      const r1 = runReplay(scenario, actions);
      const r2 = runReplay(scenario, actions);

      const match =
        r1.determinism_hash === r2.determinism_hash &&
        r1.actions_sha256 === r2.actions_sha256 &&
        r1.final_score === r2.final_score &&
        r1.picked_count === r2.picked_count &&
        r1.missed_count === r2.missed_count &&
        r1.max_combo === r2.max_combo;

      if (!match) {
        allVerified = false;
        throw new Error(`Determinism mismatch for ${trackId} seed${seed} ${agent.id}`);
      }

      const fileName = `${GAME_ID}_${trackId}_${agent.id}_seed${seed}.json`;
      const outPath = path.join(RUNS_DIR, fileName);

      const replay = {
        schema_version: "1.0",
        game_id: GAME_ID,
        commit_sha: COMMIT_SHA,
        level_id: trackId,
        rng_seed: seed,
        tick_rate_hz: TICK_RATE_HZ,
        actions,
        final_score: r1.final_score,
        frames_or_moves: r1.ticks,
        metric_label: "points",
        higher_is_better: true,
        determinism_hash: r1.determinism_hash,
        actions_sha256: r1.actions_sha256,
        agent_id: agent.id,
        verified_at: verifiedAt,
        verified_double_run: true,
        notes: `donth77/vibez.surf (${COMMIT_SHA_FULL}) headless Node adapter; exact upstream FFT, beat detection, B-spline track generator, BlockCollisionSweep (threshold 0.975), PointsManager, and PlayerController steering (14 u/s, clamp +-5).`,
        extra: {
          repo_url: "https://github.com/donth77/vibez.surf",
          commit_sha_full: COMMIT_SHA_FULL,
          bpm: scenario.bpm,
          duration_sec: scenario.durationSec,
          chunk_count: scenario.chunkCount,
          spline_point_count: scenario.splinePointCount,
          slope_intensity: Number(scenario.slopeIntensity.toFixed(6)),
          low_beats: scenario.lowBeatsCount,
          high_beats: scenario.highBeatsCount,
          max_possible_score: r1.max_possible_score,
          score_pct: r1.score_pct,
          picked_count: r1.picked_count,
          missed_count: r1.missed_count,
          unresolved_count: r1.unresolved_count,
          total_blocks: r1.total_blocks,
          accuracy_pct: r1.accuracy_pct,
          combo: r1.combo,
          max_combo: r1.max_combo,
          full_combo: r1.full_combo,
          track_completion_pct: r1.track_completion_pct,
          final_lateral: r1.final_lateral,
          total_lateral_travel: r1.total_lateral_travel,
          steering_switches: r1.steering_switches,
          mean_abs_pick_error: r1.mean_abs_pick_error,
          max_abs_pick_error: r1.max_abs_pick_error,
        },
      };

      fs.writeFileSync(outPath, JSON.stringify(replay, null, 2) + "\n");

      const row = {
        file: fileName,
        track: trackId,
        seed,
        agent: agent.id,
        score: r1.final_score,
        max_score: r1.max_possible_score,
        score_pct: r1.score_pct,
        picked: r1.picked_count,
        missed: r1.missed_count,
        total_blocks: r1.total_blocks,
        accuracy_pct: r1.accuracy_pct,
        max_combo: r1.max_combo,
        full_combo: r1.full_combo,
        completion_pct: r1.track_completion_pct,
        ticks: r1.ticks,
        travel: r1.total_lateral_travel,
        switches: r1.steering_switches,
        verified_double_run: true,
        determinism_hash: r1.determinism_hash,
        actions_sha256: r1.actions_sha256,
      };
      results.push(row);

      console.log(
        `  [${agent.id.padEnd(17)}] score=${String(r1.final_score).padStart(5)}/${r1.max_possible_score} (${r1.score_pct.toFixed(1)}%) hits=${r1.picked_count}/${r1.total_blocks} miss=${r1.missed_count} combo=${r1.max_combo} acc=${r1.accuracy_pct.toFixed(2)}% travel=${r1.total_lateral_travel.toFixed(2)} sw=${r1.steering_switches} verified=OK`
      );
    }
  }
}

const summary = {
  game_id: GAME_ID,
  repo: "donth77/vibez.surf",
  license: "MIT",
  commit_sha: COMMIT_SHA_FULL,
  tick_rate_hz: TICK_RATE_HZ,
  verified_at: verifiedAt,
  all_double_run_verified: allVerified,
  total_runs: results.length,
  runs: results,
};
fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + "\n");
console.log(`\nALL ${results.length} RUNS DOUBLE-RUN VERIFIED. Summary written to ${SUMMARY_PATH}`);
