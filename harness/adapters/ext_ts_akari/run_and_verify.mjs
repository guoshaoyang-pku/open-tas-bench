import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildScenarios } from "./scenarios.mjs";
import { NODE_BUDGET, runBaselineLocalProp, runTasCspMrv } from "./adapter.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_URL = "https://github.com/sen-ltd/akari";
const COMMIT_SHA = "c058fd01993e5086b7d176c812c3d2588317e813";
const GAME_ID = "ext_ts_akari";
const OUT_RUNS_DIR =
  process.env.OUT_RUNS_DIR ||
  path.resolve(__dirname, "../../../submissions/runs");
const SUMMARY_PATH =
  process.env.SUMMARY_PATH || path.join(__dirname, "summary.json");

function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function hashResult(scenario, r) {
  const actionsSha = sha256(JSON.stringify(r.actions));
  const stateSha = sha256(r.final_state_encoded);
  const detPayload = JSON.stringify({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.level_id,
    rng_seed: scenario.rng_seed,
    agent_id: r.agent_id,
    solved: r.solved,
    outcome: r.outcome,
    nodes_expanded: r.nodes_expanded,
    prop_steps: r.prop_steps,
    backtracks: r.backtracks,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
  });
  return {
    actions_sha256: actionsSha,
    state_sha256: stateSha,
    determinism_hash: sha256(detPayload),
  };
}

function main() {
  fs.mkdirSync(OUT_RUNS_DIR, { recursive: true });
  const scenarios = buildScenarios();
  const policies = [
    { fn: runBaselineLocalProp, name: "baseline_local_prop_v1" },
    { fn: runTasCspMrv, name: "tas_csp_mrv_v1" },
  ];

  const rows = [];
  let allMatch = true;

  for (const s of scenarios) {
    for (const p of policies) {
      const t0 = performance.now();
      const r1 = p.fn(s);
      const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(4));
      const r2 = p.fn(s);

      const h1 = hashResult(s, r1);
      const h2 = hashResult(s, r2);
      const match =
        h1.determinism_hash === h2.determinism_hash &&
        h1.actions_sha256 === h2.actions_sha256 &&
        h1.state_sha256 === h2.state_sha256;
      if (!match) allMatch = false;

      const filename = `${GAME_ID}_${s.level_id}_${p.name}_seed${s.rng_seed}.json`;
      const record = {
        schema_version: "1.0",
        game_id: GAME_ID,
        commit_sha: COMMIT_SHA,
        level_id: s.level_id,
        rng_seed: s.rng_seed,
        tick_rate_hz: 60,
        actions: r1.actions,
        final_score: r1.nodes_expanded,
        frames_or_moves: r1.actions.length,
        metric_label: "Nodes Expanded",
        higher_is_better: false,
        solved: r1.solved,
        determinism_hash: h1.determinism_hash,
        agent_id: r1.agent_id,
        verified_at: new Date().toISOString(),
        verified_double_run: match,
        notes: `Upstream ${REPO_URL} (MIT, commit ${COMMIT_SHA.slice(0, 12)}). size=${s.rows}x${s.cols}, difficulty=${s.difficulty}, outcome=${r1.outcome}, solved=${r1.solved}, nodes_expanded=${r1.nodes_expanded}, prop_steps=${r1.prop_steps}, backtracks=${r1.backtracks}, actions=${r1.actions.length}, budget=${NODE_BUDGET}.`,
        extra: {
          upstream_repo: REPO_URL,
          license: "MIT",
          shim: "ts_shim.mjs (ESM resolve hook for extensionless relative .ts imports)",
          agent_tier: r1.agent_tier,
          board_size: `${s.rows}x${s.cols}`,
          difficulty: s.difficulty,
          source: s.source,
          description: s.description,
          outcome: r1.outcome,
          solved: r1.solved,
          budget_exceeded: r1.budget_exceeded,
          node_budget: NODE_BUDGET,
          nodes_expanded: r1.nodes_expanded,
          prop_steps: r1.prop_steps,
          backtracks: r1.backtracks,
          undecided_cells: r1.undecided_cells,
          final_state: r1.final_state_encoded,
          actions_sha256: h1.actions_sha256,
          state_sha256: h1.state_sha256,
          replay_verified: match,
          double_run_match: match,
          elapsed_sec: elapsedSec,
        },
      };

      fs.writeFileSync(path.join(OUT_RUNS_DIR, filename), JSON.stringify(record, null, 2) + "\n");
      rows.push({
        level_id: s.level_id,
        board_size: `${s.rows}x${s.cols}`,
        difficulty: s.difficulty,
        agent_id: r1.agent_id,
        solved: r1.solved,
        outcome: r1.outcome,
        nodes_expanded: r1.nodes_expanded,
        prop_steps: r1.prop_steps,
        backtracks: r1.backtracks,
        actions: r1.actions.length,
        double_run_match: match,
        determinism_hash: h1.determinism_hash,
        actions_sha256: h1.actions_sha256,
        state_sha256: h1.state_sha256,
        filename,
      });
    }
  }

  const summary = {
    game_id: GAME_ID,
    upstream_repo: REPO_URL,
    commit_sha: COMMIT_SHA,
    license: "MIT",
    total_runs: rows.length,
    baseline_solved: rows.filter((r) => r.agent_id === "baseline_local_prop_v1" && r.solved).length,
    tas_solved: rows.filter((r) => r.agent_id === "tas_csp_mrv_v1" && r.solved).length,
    all_double_run_match: allMatch,
    rows,
  };
  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + "\n");
  console.log(JSON.stringify(summary, null, 2));
  if (!allMatch) process.exit(1);
}

main();
