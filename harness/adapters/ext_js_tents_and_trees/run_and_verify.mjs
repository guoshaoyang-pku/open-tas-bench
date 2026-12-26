import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  UPSTREAM_REPO,
  UPSTREAM_URL,
  COMMIT_SHA,
  LICENSE,
  createSolverContext,
  extractTrees,
  verifySolution,
  solveBaselineLocalForced,
  solveTasUpstreamMrv,
} from "./tents_and_trees_env.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUZZLES = JSON.parse(fs.readFileSync(path.join(__dirname, "puzzles.json"), "utf8"));

const MAX_NODES = 200000;
const METRIC_LABEL = "Nodes expanded (lower is better)";
const AGENTS = [
  { id: "baseline_local_forced", tier: "baseline" },
  { id: "tas_upstream_mrv", tier: "tas_search" },
];

function sha256Prefixed(input) {
  return "sha256:" + crypto.createHash("sha256").update(input).digest("hex");
}

function parseArg(name, fallback) {
  const idx = process.argv.indexOf(name);
  if (idx !== -1 && idx + 1 < process.argv.length) return process.argv[idx + 1];
  return fallback;
}

const outDir = parseArg("--out-dir", path.join(__dirname, "runs_out"));
const summaryPath = parseArg("--summary", path.join(__dirname, "summary.json"));
fs.mkdirSync(outDir, { recursive: true });

function executeOnce(puzzle, agentId) {
  const t0 = performance.now();
  let res;
  if (agentId === "baseline_local_forced") {
    res = solveBaselineLocalForced(puzzle.treeMap, puzzle.topHints, puzzle.leftHints);
  } else {
    const tt = createSolverContext();
    res = solveTasUpstreamMrv(tt, puzzle.treeMap, puzzle.topHints, puzzle.leftHints, {
      maxNodes: MAX_NODES,
    });
  }
  const elapsedMs = Number((performance.now() - t0).toFixed(2));

  let verified = false;
  let verifyReason = "not_solved";
  if (res.solved && res.solution) {
    const v = verifySolution(puzzle.treeMap, puzzle.topHints, puzzle.leftHints, res.solution);
    verified = v.valid;
    verifyReason = v.reason;
    if (!verified) {
      throw new Error(`Invalid solution on ${puzzle.id} (${agentId}): ${v.reason}`);
    }
  }

  const actions =
    res.solved && res.solution
      ? res.solution
          .slice()
          .sort((a, b) => a[0] - b[0] || a[1] - b[1])
          .map(([r, c]) => `tent:${r},${c}`)
      : [];

  const actionsSha = sha256Prefixed(JSON.stringify(actions));
  const statePayload = {
    level_id: puzzle.id,
    rows: puzzle.rows,
    cols: puzzle.cols,
    treeMap: puzzle.treeMap,
    topHints: puzzle.topHints,
    leftHints: puzzle.leftHints,
    solved: res.solved,
    status: res.status,
    actions,
    nodes_expanded: res.nodes_expanded,
    aux_steps: res.aux_steps,
    total_steps: res.total_steps,
    upstream_rules_fired: res.upstream_rules_fired,
  };
  const stateSha = sha256Prefixed(JSON.stringify(statePayload));
  const detSha = sha256Prefixed(
    `${COMMIT_SHA}|${puzzle.id}|${agentId}|${puzzle.seed}|${actionsSha}|${stateSha}`
  );

  return {
    res,
    elapsedMs,
    verified,
    verifyReason,
    actions,
    actionsSha,
    stateSha,
    detSha,
  };
}

const verifiedAt = new Date().toISOString();
const rows = [];
let allDeterministic = true;

for (const puzzle of PUZZLES) {
  const treeCount = extractTrees(puzzle.treeMap).length;
  for (const agent of AGENTS) {
    const r1 = executeOnce(puzzle, agent.id);
    const r2 = executeOnce(puzzle, agent.id);

    const detMatch =
      r1.detSha === r2.detSha &&
      r1.actionsSha === r2.actionsSha &&
      r1.stateSha === r2.stateSha &&
      r1.res.nodes_expanded === r2.res.nodes_expanded &&
      r1.res.aux_steps === r2.res.aux_steps &&
      r1.res.total_steps === r2.res.total_steps &&
      r1.res.upstream_rules_fired === r2.res.upstream_rules_fired &&
      r1.res.solved === r2.res.solved &&
      r1.res.status === r2.res.status;

    if (!detMatch) {
      allDeterministic = false;
      throw new Error(`Nondeterminism detected on ${puzzle.id} / ${agent.id}`);
    }

    const replayFile = `ext_js_tents_and_trees_${puzzle.id}_${agent.id}.json`;
    const record = {
      schema_version: "1.0",
      game_id: "ext_js_tents_and_trees",
      commit_sha: COMMIT_SHA,
      level_id: puzzle.id,
      rng_seed: puzzle.seed,
      tick_rate_hz: 60,
      actions: r1.actions,
      final_score: r1.res.nodes_expanded,
      frames_or_moves: r1.res.total_steps,
      metric_label: METRIC_LABEL,
      higher_is_better: false,
      solved: r1.res.solved,
      determinism_hash: r1.detSha,
      agent_id: agent.id,
      verified_at: verifiedAt,
      verified_double_run: true,
      notes: `Upstream https://github.com/${UPSTREAM_REPO} (${LICENSE}, commit ${COMMIT_SHA.slice(0, 12)}). puzzle=${puzzle.id} (${puzzle.rows}x${puzzle.cols}, trees=${treeCount}), agent=${agent.id}, status=${r1.res.status}, solved=${r1.res.solved}, nodes=${r1.res.nodes_expanded}, aux_steps=${r1.res.aux_steps}, total_steps=${r1.res.total_steps}, upstream_rules_fired=${r1.res.upstream_rules_fired}, tents=${r1.actions.length}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_url: UPSTREAM_URL,
        license: LICENSE,
        rows: puzzle.rows,
        cols: puzzle.cols,
        tree_count: treeCount,
        difficulty_tag: puzzle.difficulty,
        agent_tier: agent.tier,
        max_nodes_budget: MAX_NODES,
        status: r1.res.status,
        solved: r1.res.solved,
        nodes_expanded: r1.res.nodes_expanded,
        aux_steps: r1.res.aux_steps,
        total_steps: r1.res.total_steps,
        upstream_rules_fired: r1.res.upstream_rules_fired,
        tents_placed: r1.actions.length,
        elapsed_ms: r1.elapsedMs,
        actions_sha256: r1.actionsSha,
        state_sha256: r1.stateSha,
        replay_verified: r1.res.solved ? r1.verified : true,
        verify_reason: r1.verifyReason,
      },
    };

    fs.writeFileSync(path.join(outDir, replayFile), JSON.stringify(record, null, 2) + "\n");
    rows.push({
      replay_file: replayFile,
      level_id: puzzle.id,
      size: `${puzzle.rows}x${puzzle.cols}`,
      trees: treeCount,
      agent_id: agent.id,
      status: r1.res.status,
      solved: r1.res.solved,
      nodes_expanded: r1.res.nodes_expanded,
      aux_steps: r1.res.aux_steps,
      total_steps: r1.res.total_steps,
      upstream_rules_fired: r1.res.upstream_rules_fired,
      elapsed_ms: r1.elapsedMs,
      double_run_match: detMatch,
      determinism_hash: r1.detSha,
      actions_sha256: r1.actionsSha,
      state_sha256: r1.stateSha,
    });
  }
}

const summary = {
  game_id: "ext_js_tents_and_trees",
  upstream_repo: UPSTREAM_REPO,
  upstream_url: UPSTREAM_URL,
  commit_sha: COMMIT_SHA,
  license: LICENSE,
  generated_at: verifiedAt,
  puzzles_count: PUZZLES.length,
  runs_count: rows.length,
  all_double_run_match: allDeterministic,
  metric_label: METRIC_LABEL,
  results: rows,
};

fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
