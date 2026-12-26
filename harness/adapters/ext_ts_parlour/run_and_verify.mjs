// Double-run deterministic verification & replay JSON exporter for ext_ts_parlour.
import fs from "node:fs";
import path from "node:path";
import { GAME_ID, runBaselineGreedy, runTasSolver } from "./adapter.mjs";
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
    ["baseline", () => runBaselineGreedy(scenario)],
    ["tas", () => runTasSolver(scenario)],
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
      rules_preset: scenario.rules_preset,
      free_cells: scenario.free_cells,
      agent_id: r1.agent_id,
      agent_tier: label,
      outcome: r1.extra.outcome,
      solved: r1.solved,
      final_score: r1.final_score,
      frames_or_moves: r1.frames_or_moves,
      solver_nodes: r1.extra.solver_nodes,
      budget_exceeded: r1.extra.budget_exceeded,
      elapsed_sec: r1.extra.elapsed_sec,
      double_run_match: matched,
      determinism_hash: r1.determinism_hash,
      actions_sha256: r1.extra.actions_sha256,
      state_sha256: r1.extra.state_sha256,
    });

    console.log(
      `[${matched ? "OK" : "FAIL"}] ${filename} | solved=${r1.solved} | score=${r1.final_score}/52 | moves=${r1.frames_or_moves} | nodes=${r1.extra.solver_nodes} | t=${r1.extra.elapsed_sec}s | outcome=${r1.extra.outcome}`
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
