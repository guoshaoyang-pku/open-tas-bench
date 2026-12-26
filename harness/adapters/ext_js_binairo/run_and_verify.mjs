import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SCENARIOS } from "./scenarios.mjs";
import { AGENTS, DEFAULT_SEED } from "./solver.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const COMMIT_SHA = "556795fe17b432d9103bd89e3857e7f7cfccd58f";
const UPSTREAM_URL = "https://github.com/lozinsky/binairo";
const OUT_DIR = process.env.OUT_DIR || path.resolve(__dirname, "runs");
const VERIFIED_AT = process.env.VERIFIED_AT || new Date().toISOString();

function sha256Hex(obj) {
  const s = typeof obj === "string" ? obj : JSON.stringify(obj);
  return "sha256:" + crypto.createHash("sha256").update(s, "utf8").digest("hex");
}

function scoreOutcome(solved, nodesExpanded, maxNodes) {
  if (!solved) return 0;
  return Math.max(1, maxNodes - nodesExpanded);
}

function runOne(scenario, agentDef) {
  const t0 = performance.now();
  const res = agentDef.solve(scenario.rows, scenario.maxNodes);
  const elapsedMs = Number((performance.now() - t0).toFixed(2));
  const actionsSha = sha256Hex(res.actions);
  const stateObj = {
    level_id: scenario.id,
    size: scenario.size,
    initial_rows: scenario.rows,
    status: res.status,
    solved: res.solved,
    nodes_expanded: res.nodesExpanded,
    prop_steps: res.propSteps,
    backtracks: res.backtracks,
    rule_counts: res.ruleCounts,
    final_rows: res.finalRows,
    upstream_valid: res.verification.valid,
  };
  const stateSha = sha256Hex(stateObj);
  const detHash = sha256Hex({
    game_id: "ext_js_binairo",
    commit_sha: COMMIT_SHA,
    level_id: scenario.id,
    agent_id: agentDef.id,
    rng_seed: DEFAULT_SEED,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
  });
  return { res, elapsedMs, actionsSha, stateSha, detHash };
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const rows = [];
let allVerified = true;

for (const scenario of SCENARIOS) {
  for (const agentDef of AGENTS) {
    const r1 = runOne(scenario, agentDef);
    const r2 = runOne(scenario, agentDef);
    const ok =
      r1.detHash === r2.detHash &&
      r1.actionsSha === r2.actionsSha &&
      r1.stateSha === r2.stateSha;
    if (!ok) allVerified = false;

    const solved = r1.res.solved;
    const finalScore = scoreOutcome(solved, r1.res.nodesExpanded, scenario.maxNodes);
    const fname = `ext_js_binairo_${scenario.id}_${agentDef.id}.json`;
    const replay = {
      schema_version: "1.0",
      game_id: "ext_js_binairo",
      commit_sha: COMMIT_SHA,
      level_id: scenario.id,
      rng_seed: DEFAULT_SEED,
      tick_rate_hz: 0,
      actions: r1.res.actions,
      final_score: finalScore,
      frames_or_moves: r1.res.nodesExpanded,
      metric_label: "Search efficiency score (solved: max(1, 25000 - nodes_expanded), unsolved: 0)",
      higher_is_better: true,
      solved,
      determinism_hash: r1.detHash,
      agent_id: agentDef.id,
      verified_at: VERIFIED_AT,
      verified_double_run: ok,
      notes: `Upstream ${UPSTREAM_URL} (MIT, commit ${COMMIT_SHA.slice(0, 12)}). puzzle=${scenario.id} (${scenario.size}x${scenario.size}, ${scenario.difficulty}, clues=${scenario.clues}/${scenario.totalCells}), agent=${agentDef.id}, status=${r1.res.status}, solved=${solved}, nodes=${r1.res.nodesExpanded}, prop_steps=${r1.res.propSteps}, backtracks=${r1.res.backtracks}, upstream_valid=${r1.res.verification.valid}.`,
      extra: {
        upstream_repo: "lozinsky/binairo",
        upstream_url: UPSTREAM_URL,
        license: "MIT",
        size: scenario.size,
        difficulty: scenario.difficulty,
        gen_seed: scenario.genSeed,
        clues: scenario.clues,
        total_cells: scenario.totalCells,
        density: scenario.density,
        initial_rows: scenario.rows,
        agent_tier: agentDef.tier,
        agent_label: agentDef.label,
        status: r1.res.status,
        solved,
        nodes_expanded: r1.res.nodesExpanded,
        prop_steps: r1.res.propSteps,
        backtracks: r1.res.backtracks,
        rule_counts: r1.res.ruleCounts,
        max_nodes: scenario.maxNodes,
        moves_placed: r1.res.actions.length,
        upstream_valid: r1.res.verification.valid,
        upstream_errors: r1.res.verification.errors,
        final_rows: r1.res.finalRows,
        elapsed_ms: r1.elapsedMs,
        actions_sha256: r1.actionsSha,
        state_sha256: r1.stateSha,
        replay_verified: ok,
      },
    };
    fs.writeFileSync(path.join(OUT_DIR, fname), JSON.stringify(replay, null, 2) + "\n", "utf8");
    rows.push({
      file: fname,
      scenario: scenario.id,
      size: `${scenario.size}x${scenario.size}`,
      diff: scenario.difficulty,
      agent: agentDef.id,
      status: r1.res.status,
      solved,
      nodes: r1.res.nodesExpanded,
      prop: r1.res.propSteps,
      bt: r1.res.backtracks,
      score: finalScore,
      ok,
      ms: r1.elapsedMs,
      det: r1.detHash,
      act: r1.actionsSha,
      st: r1.stateSha,
    });
  }
}

console.log(JSON.stringify({ allVerified, count: rows.length, rows }, null, 2));
if (!allVerified) process.exit(1);
