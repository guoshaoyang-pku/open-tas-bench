import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  UPSTREAM_REPO,
  UPSTREAM_URL,
  COMMIT_SHA,
  LICENSE,
  createStarBattleContext,
  verifySolution,
  solveBaselineRowBacktrack,
  solveTasCpMrv,
} from "./starbattle_env.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUZZLES = JSON.parse(fs.readFileSync(path.join(__dirname, "puzzles.json"), "utf8"));

const MAX_NODES = 250000;
const METRIC_LABEL = "Nodes expanded (lower is better)";
const AGENTS = [
  { id: "baseline_row_backtrack", tier: "baseline" },
  { id: "tas_cp_mrv_backtrack", tier: "tas_search" },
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
  const ctx = createStarBattleContext(puzzle.seed);
  const t0 = performance.now();
  let res;
  if (agentId === "baseline_row_backtrack") {
    res = solveBaselineRowBacktrack(ctx, puzzle.N, puzzle.K, puzzle.regions, {
      relaxed: false,
      maxNodes: MAX_NODES,
    });
  } else {
    res = solveTasCpMrv(puzzle.N, puzzle.K, puzzle.regions, {
      relaxed: false,
      maxNodes: MAX_NODES,
    });
  }
  const elapsedMs = Number((performance.now() - t0).toFixed(2));

  let verified = false;
  let verifyReason = "not_solved";
  if (res.solved && res.solution) {
    const v = verifySolution(puzzle.N, puzzle.K, puzzle.regions, res.solution, false);
    verified = v.valid;
    verifyReason = v.reason;
    if (!verified) {
      throw new Error(`Invalid solution on ${puzzle.id} (${agentId}): ${v.reason}`);
    }
  }

  const actions = res.solved && res.solution
    ? res.solution.map(([r, c]) => `place:${r},${c}`)
    : [];

  const actionsSha = sha256Prefixed(JSON.stringify(actions));
  const statePayload = {
    level_id: puzzle.id,
    N: puzzle.N,
    K: puzzle.K,
    regions: puzzle.regions,
    solved: res.solved,
    status: res.status,
    actions,
    nodes_expanded: res.nodes_expanded,
    aux_steps: res.aux_steps,
    total_steps: res.total_steps,
  };
  const stateSha = sha256Prefixed(JSON.stringify(statePayload));
  const detSha = sha256Prefixed(`${COMMIT_SHA}|${puzzle.id}|${agentId}|${puzzle.seed}|${actionsSha}|${stateSha}`);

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
  for (const agent of AGENTS) {
    const r1 = executeOnce(puzzle, agent.id);
    const r2 = executeOnce(puzzle, agent.id);

    const detMatch =
      r1.detSha === r2.detSha &&
      r1.actionsSha === r2.actionsSha &&
      r1.stateSha === r2.stateSha &&
      r1.res.nodes_expanded === r2.res.nodes_expanded &&
      r1.res.total_steps === r2.res.total_steps &&
      r1.res.solved === r2.res.solved &&
      r1.res.status === r2.res.status;

    if (!detMatch) {
      allDeterministic = false;
      throw new Error(`Nondeterminism detected on ${puzzle.id} / ${agent.id}`);
    }

    const replayFile = `ext_js_starbattle_${puzzle.id}_${agent.id}.json`;
    const record = {
      schema_version: "1.0",
      game_id: "ext_js_starbattle",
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
      notes: `Upstream https://github.com/${UPSTREAM_REPO} (${LICENSE}, commit ${COMMIT_SHA.slice(0, 12)}). puzzle=${puzzle.id} (${puzzle.N}x${puzzle.N}, ${puzzle.K}-star, connected=${puzzle.connected}, upstream_sols_cap2=${puzzle.solsCount}), agent=${agent.id}, status=${r1.res.status}, solved=${r1.res.solved}, nodes=${r1.res.nodes_expanded}, aux_steps=${r1.res.aux_steps}, total_steps=${r1.res.total_steps}, stars=${r1.actions.length}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_url: UPSTREAM_URL,
        license: LICENSE,
        board_size: puzzle.N,
        stars_per_unit: puzzle.K,
        connected_regions: puzzle.connected,
        upstream_sols_cap2: puzzle.solsCount,
        agent_tier: agent.tier,
        max_nodes_budget: MAX_NODES,
        status: r1.res.status,
        solved: r1.res.solved,
        nodes_expanded: r1.res.nodes_expanded,
        aux_steps: r1.res.aux_steps,
        total_steps: r1.res.total_steps,
        stars_placed: r1.actions.length,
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
      N: puzzle.N,
      K: puzzle.K,
      agent_id: agent.id,
      status: r1.res.status,
      solved: r1.res.solved,
      nodes_expanded: r1.res.nodes_expanded,
      aux_steps: r1.res.aux_steps,
      total_steps: r1.res.total_steps,
      elapsed_ms: r1.elapsedMs,
      double_run_match: detMatch,
      determinism_hash: r1.detSha,
      actions_sha256: r1.actionsSha,
      state_sha256: r1.stateSha,
    });
    console.log(
      `${puzzle.id} | ${agent.id} | status=${r1.res.status} | solved=${r1.res.solved} | nodes=${r1.res.nodes_expanded} | aux=${r1.res.aux_steps} | total=${r1.res.total_steps} | det=${detMatch}`
    );
  }
}

const summary = {
  game_id: "ext_js_starbattle",
  upstream_repo: UPSTREAM_REPO,
  upstream_url: UPSTREAM_URL,
  license: LICENSE,
  commit_sha: COMMIT_SHA,
  verified_at: verifiedAt,
  all_deterministic: allDeterministic,
  total_runs: rows.length,
  max_nodes_budget: MAX_NODES,
  metric_label: METRIC_LABEL,
  results: rows,
};

fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n");
console.log(`DONE total_runs=${rows.length} all_deterministic=${allDeterministic}`);
