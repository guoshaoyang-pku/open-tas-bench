import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runScenario, GAME_ID, COMMIT_SHA } from "./adapter.mjs";
import { SCENARIOS } from "./scenarios.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = process.env.OUT_DIR || path.join(here, "runs");
fs.mkdirSync(outDir, { recursive: true });

const AGENTS = ["baseline_naive_v1", "tas_belief_tracker_v1"];

const summaryRows = [];
let allMatch = true;

for (const sc of SCENARIOS) {
  for (const agent of AGENTS) {
    const r1 = runScenario(sc, agent);
    const r2 = runScenario(sc, agent);

    const detMatch = r1.determinism_hash === r2.determinism_hash;
    const actMatch = r1.extra.actions_sha256 === r2.extra.actions_sha256;
    const stMatch = r1.extra.state_sha256 === r2.extra.state_sha256;
    const doubleRunMatch = detMatch && actMatch && stMatch;
    if (!doubleRunMatch) allMatch = false;

    r1.verified_double_run = doubleRunMatch;
    r1.extra.replay_verified = doubleRunMatch;
    r1.extra.double_run_match = doubleRunMatch;

    const fname = `${GAME_ID}_${sc.level_id}_${agent}_seed${sc.rng_seed}.json`;
    const fpath = path.join(outDir, fname);
    fs.writeFileSync(fpath, JSON.stringify(r1, null, 2) + "\n", "utf8");

    summaryRows.push({
      file: fname,
      level_id: sc.level_id,
      rng_seed: sc.rng_seed,
      players: sc.players_count,
      agent_id: agent,
      score: r1.final_score,
      max_score: r1.extra.max_score,
      moves: r1.frames_or_moves,
      strikes: r1.extra.strikes,
      hints_left: r1.extra.hints_remaining,
      solved: r1.solved,
      double_run_match: doubleRunMatch,
      determinism_hash: r1.determinism_hash,
      actions_sha256: r1.extra.actions_sha256,
      state_sha256: r1.extra.state_sha256,
    });
  }
}

const summary = {
  game_id: GAME_ID,
  commit_sha: COMMIT_SHA,
  total_runs: summaryRows.length,
  all_double_run_match: allMatch,
  rows: summaryRows,
};
fs.writeFileSync(path.join(here, "summary.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");

console.log(`=== ${GAME_ID} (${summaryRows.length} runs, all_match=${allMatch}) ===`);
for (const row of summaryRows) {
  console.log(
    `${row.level_id} | ${row.players}p | ${row.agent_id.padEnd(22)} | score=${String(row.score).padStart(2)}/${row.max_score} | moves=${String(row.moves).padStart(2)} | strikes=${row.strikes} | solved=${row.solved} | match=${row.double_run_match} | ${row.determinism_hash.slice(0, 19)}`
  );
}
if (!allMatch) process.exit(1);
