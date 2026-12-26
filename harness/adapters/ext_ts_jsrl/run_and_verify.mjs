import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SCENARIOS } from "./scenarios.mjs";
import "./ts_shim.mjs";
const { runEpisode } = await import("./adapter.mjs");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPSTREAM_REPO = "https://github.com/slashman/jsrl";
const COMMIT_SHA = "1feeb629898f1be647a83568ba89bf2c12fc2dd6";
const GAME_ID = "ext_ts_jsrl";

const POLICIES = [
  { id: "baseline_greedy_v1", tier: "baseline" },
  { id: "tas_astar_risk_v1", tier: "tas" },
];

const args = process.argv.slice(2);
const outFlagIdx = args.indexOf("--out");
const outDir =
  outFlagIdx >= 0 && args[outFlagIdx + 1]
    ? path.resolve(args[outFlagIdx + 1])
    : path.join(__dirname, "out_runs");
fs.mkdirSync(outDir, { recursive: true });

const results = [];
let allMatch = true;

for (const sc of SCENARIOS) {
  for (const pol of POLICIES) {
    const r1 = runEpisode(sc, pol.id);
    const r2 = runEpisode(sc, pol.id);

    const detMatch = r1.determinism_hash === r2.determinism_hash;
    const actMatch = r1.actions_sha256 === r2.actions_sha256;
    const stateMatch = r1.state_sha256 === r2.state_sha256;
    const match = detMatch && actMatch && stateMatch;
    if (!match) allMatch = false;

    const shaOk =
      r1.determinism_hash.startsWith("sha256:") &&
      r1.actions_sha256.startsWith("sha256:") &&
      r1.state_sha256.startsWith("sha256:");
    if (!shaOk) {
      throw new Error(`Invalid sha256 prefix for ${sc.id} / ${pol.id}`);
    }

    const replayFile = `${GAME_ID}_${sc.id}_${pol.id}_seed${sc.seed}.json`;
    const nowIso = new Date().toISOString();
    const record = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: sc.id,
      rng_seed: sc.seed,
      tick_rate_hz: 60,
      actions: r1.actions,
      final_score: r1.turns,
      frames_or_moves: r1.turns,
      metric_label: "Turns Taken",
      higher_is_better: false,
      solved: r1.solved,
      determinism_hash: r1.determinism_hash,
      agent_id: pol.id,
      verified_at: nowIso,
      verified_double_run: match,
      notes:
        `Upstream ${UPSTREAM_REPO} (MIT, commit ${COMMIT_SHA.slice(0, 12)}). ` +
        `mode=${sc.mode}, difficulty=${sc.difficulty}, size=${sc.width}x${sc.height}, ` +
        `outcome=${r1.outcome}, solved=${r1.solved}, turns=${r1.turns}/${r1.max_turns}, ` +
        `items=${r1.items_collected}/${r1.total_items}, hp=${r1.final_hp}/${r1.start_hp}, ` +
        `damage=${r1.damage_taken}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        license: "MIT",
        shim:
          "ts_shim.mjs (headless window.ut.Tile stub, ESM extensionless .ts resolve hook, Mulberry32 Random.ts override)",
        agent_tier: pol.tier,
        mode: sc.mode,
        difficulty: sc.difficulty,
        map_size: `${sc.width}x${sc.height}`,
        description: sc.description,
        outcome: r1.outcome,
        solved: r1.solved,
        budget_exceeded: r1.budget_exceeded,
        max_turns: r1.max_turns,
        turns: r1.turns,
        items_collected: r1.items_collected,
        total_items: r1.total_items,
        start_hp: r1.start_hp,
        final_hp: r1.final_hp,
        damage_taken: r1.damage_taken,
        final_state: r1.final_state,
        actions_sha256: r1.actions_sha256,
        state_sha256: r1.state_sha256,
        replay_verified: match,
        double_run_match: match,
        det_match: detMatch,
        act_match: actMatch,
        state_match: stateMatch,
        elapsed_sec: r1.elapsed_sec,
      },
    };

    fs.writeFileSync(
      path.join(outDir, replayFile),
      JSON.stringify(record, null, 2) + "\n",
      "utf8"
    );

    results.push({
      file: replayFile,
      scenario_id: sc.id,
      seed: sc.seed,
      difficulty: sc.difficulty,
      policy_id: pol.id,
      tier: pol.tier,
      solved: r1.solved,
      outcome: r1.outcome,
      turns: r1.turns,
      max_turns: r1.max_turns,
      items: `${r1.items_collected}/${r1.total_items}`,
      hp: `${r1.final_hp}/${r1.start_hp}`,
      damage: r1.damage_taken,
      determinism_hash: r1.determinism_hash,
      actions_sha256: r1.actions_sha256,
      state_sha256: r1.state_sha256,
      double_run_match: match,
      elapsed_sec: r1.elapsed_sec,
    });
  }
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  license: "MIT",
  total_runs: results.length,
  solved_runs: results.filter((r) => r.solved).length,
  baseline_solved: results.filter((r) => r.tier === "baseline" && r.solved).length,
  tas_solved: results.filter((r) => r.tier === "tas" && r.solved).length,
  all_double_run_match: allMatch,
  generated_at: new Date().toISOString(),
  results,
};

fs.writeFileSync(
  path.join(outDir, "summary.json"),
  JSON.stringify(summary, null, 2) + "\n",
  "utf8"
);

console.log(
  `JSRL_SUMMARY total=${summary.total_runs} solved=${summary.solved_runs} ` +
    `baseline=${summary.baseline_solved}/8 tas=${summary.tas_solved}/8 double_run_ok=${allMatch}`
);
for (const r of results) {
  console.log(
    `${r.scenario_id} | ${r.policy_id} | solved=${r.solved} (${r.outcome}) | ` +
      `turns=${r.turns}/${r.max_turns} | items=${r.items} | hp=${r.hp} | ` +
      `match=${r.double_run_match} | det=${r.determinism_hash.slice(0, 19)}`
  );
}
if (!allMatch) {
  process.exit(1);
}
