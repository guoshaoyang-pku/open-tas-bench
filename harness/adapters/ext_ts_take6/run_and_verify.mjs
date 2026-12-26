// Double-run deterministic verification & replay JSON exporter for ext_ts_take6.
import fs from "node:fs";
import path from "node:path";
import { GAME_ID, runBaselineNaive, runTasExpectedPenalty } from "./adapter.mjs";
import { SCENARIOS } from "./scenarios.mjs";

const outDirArg = process.argv.indexOf("--out-dir");
const OUT_DIR =
  outDirArg >= 0 && process.argv[outDirArg + 1]
    ? path.resolve(process.argv[outDirArg + 1])
    : path.resolve(process.cwd(), "out_runs");

fs.mkdirSync(OUT_DIR, { recursive: true });

const results = [];
let allMatched = true;

for (const scenario of SCENARIOS) {
  for (const [label, fn] of [
    ["baseline", () => runBaselineNaive(scenario)],
    ["tas", () => runTasExpectedPenalty(scenario)],
  ]) {
    const r1 = fn();
    const r2 = fn();

    const detMatch = r1.determinism_hash === r2.determinism_hash;
    const actMatch = r1.extra.actions_sha256 === r2.extra.actions_sha256;
    const stateMatch = r1.extra.state_sha256 === r2.extra.state_sha256;
    const matched = detMatch && actMatch && stateMatch;

    if (!matched) {
      allMatched = false;
      console.error(
        `MISMATCH ${scenario.level_id} ${label}: det=${detMatch} act=${actMatch} state=${stateMatch}`
      );
    }

    r1.verified_double_run = matched;
    r1.extra.double_run_match = matched;

    const filename = `${GAME_ID}_${scenario.level_id}_${r1.agent_id}_seed${scenario.rng_seed}.json`;
    const filePath = path.join(OUT_DIR, filename);
    fs.writeFileSync(filePath, JSON.stringify(r1, null, 2) + "\n", "utf8");

    results.push({
      file: filename,
      level_id: scenario.level_id,
      rng_seed: scenario.rng_seed,
      num_players: scenario.num_players,
      points_limit: scenario.points_limit,
      hand_size: scenario.hand_size,
      agent_id: r1.agent_id,
      agent_tier: label,
      outcome: r1.extra.outcome,
      solved: r1.solved,
      final_score: r1.final_score,
      best_opponent_points: r1.extra.best_opponent_points,
      margin_vs_best_opp: r1.extra.margin_vs_best_opp,
      frames_or_moves: r1.frames_or_moves,
      rounds: r1.extra.rounds,
      elapsed_sec: r1.extra.elapsed_sec,
      double_run_match: matched,
      determinism_hash: r1.determinism_hash,
      actions_sha256: r1.extra.actions_sha256,
      state_sha256: r1.extra.state_sha256,
    });

    console.log(
      `[${matched ? "OK" : "FAIL"}] ${filename} | solved=${r1.solved} | p0_pts=${r1.final_score} | best_opp=${r1.extra.best_opponent_points} | margin=${r1.extra.margin_vs_best_opp} | rounds=${r1.extra.rounds} | moves=${r1.frames_or_moves} | t=${r1.extra.elapsed_sec}s | outcome=${r1.extra.outcome}`
    );
  }
}

const summaryPath = path.join(OUT_DIR, "summary.json");
fs.writeFileSync(
  summaryPath,
  JSON.stringify(
    {
      game_id: GAME_ID,
      total_runs: results.length,
      all_double_run_match: allMatched,
      runs: results,
    },
    null,
    2
  ) + "\n",
  "utf8"
);

if (!allMatched) {
  process.exit(1);
}
console.log(`\nALL ${results.length} RUNS DOUBLE-RUN VERIFIED (100% MATCH).`);
