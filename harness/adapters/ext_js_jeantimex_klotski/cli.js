"use strict";

const fs = require("fs");
const path = require("path");
const { getCuratedLevels } = require("./levels.js");
const { replayAndVerify, sha256Hex } = require("./engine.js");
const { solveBaselineGreedyDFS, solveOptimalUpstream } = require("./solver.js");

const GAME_ID = "ext_js_jeantimex_klotski";
const UPSTREAM_REPO = "jeantimex/klotski";
const UPSTREAM_URL = "https://github.com/jeantimex/klotski";
const COMMIT_SHA = "6e54380cd881e72da74e61df1dda07ebc0e695b0";
const RNG_SEED = 42;

function runVariant(level, variant, solverFn) {
  const t0 = performance.now();
  const res = solverFn();
  const solveMs = Number((performance.now() - t0).toFixed(2));
  const verified = replayAndVerify(level, res.moves);
  if (verified.solved !== res.solved) {
    throw new Error(
      `Verification mismatch for ${level.level_id}/${variant}: solver=${res.solved} replay=${verified.solved}`
    );
  }
  const actionsSha = sha256Hex(JSON.stringify(verified.actions));
  const stateSha = sha256Hex(verified.finalState);
  const determinismHash = sha256Hex(
    `${GAME_ID}|${COMMIT_SHA}|${level.level_id}|${RNG_SEED}|${variant}|${verified.solved}|${verified.actions.length}|${actionsSha}|${stateSha}`
  );
  return {
    res,
    verified,
    solveMs,
    actionsSha,
    stateSha,
    determinismHash,
  };
}

function main() {
  const outDir = process.argv[2]
    ? path.resolve(process.argv[2])
    : path.resolve(__dirname, "..", "..", "..", "submissions", "runs");
  fs.mkdirSync(outDir, { recursive: true });

  const levels = getCuratedLevels();
  const verifiedAt = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const summaryRows = [];

  for (const level of levels) {
    const configs = [
      {
        variant: "baseline",
        agentId: "baseline_greedy_dfs_20k",
        fn: () => solveBaselineGreedyDFS(level, { maxNodes: 20000, maxDepth: 300 }),
      },
      {
        variant: "tas_opt",
        agentId: "tas_opt_bfs_mirror",
        fn: () => solveOptimalUpstream(level, RNG_SEED),
      },
    ];

    for (const cfg of configs) {
      const r1 = runVariant(level, cfg.variant, cfg.fn);
      const r2 = runVariant(level, cfg.variant, cfg.fn);

      const detOk =
        r1.determinismHash === r2.determinismHash &&
        r1.actionsSha === r2.actionsSha &&
        r1.stateSha === r2.stateSha &&
        r1.verified.solved === r2.verified.solved &&
        r1.verified.actions.length === r2.verified.actions.length;

      if (!detOk) {
        throw new Error(`Determinism check FAILED for ${level.level_id}_${cfg.variant}`);
      }

      const movesCount = r1.verified.actions.length;
      const finalScore = r1.verified.solved ? movesCount : 9999;
      const fileName = `${GAME_ID}_${level.level_id}_${cfg.variant}.json`;
      const replay = {
        schema_version: "1.0",
        game_id: GAME_ID,
        commit_sha: COMMIT_SHA,
        level_id: level.level_id,
        rng_seed: RNG_SEED,
        tick_rate_hz: 1,
        actions: r1.verified.actions,
        final_score: finalScore,
        frames_or_moves: movesCount,
        metric_label: "moves_to_solve",
        higher_is_better: false,
        determinism_hash: r1.determinismHash,
        actions_sha256: r1.actionsSha,
        state_sha256: r1.stateSha,
        agent_id: cfg.agentId,
        verified_at: verifiedAt,
        verified_double_run: true,
        solved: r1.verified.solved,
        notes: `${UPSTREAM_REPO} (${COMMIT_SHA.slice(0, 10)}, MIT); puzzle=${level.upstream_name} (${level.english_name}), difficulty=${level.difficulty}, variant=${cfg.variant}, status=${r1.res.status}, solved=${r1.verified.solved}, moves=${movesCount}.`,
        extra: {
          upstream_repo: UPSTREAM_REPO,
          upstream_url: UPSTREAM_URL,
          upstream_commit: COMMIT_SHA,
          license: "MIT",
          upstream_puzzle_name: level.upstream_name,
          english_name: level.english_name,
          difficulty: level.difficulty,
          variant: cfg.variant,
          status: r1.res.status,
          solved: r1.verified.solved,
          solve_ms: r1.solveMs,
          ...(r1.res.expandedNodes !== undefined
            ? { expanded_nodes: r1.res.expandedNodes, visited_states: r1.res.visitedStates }
            : {}),
          ...(r1.res.mergedSteps !== undefined ? { merged_steps: r1.res.mergedSteps } : {}),
        },
      };

      fs.writeFileSync(path.join(outDir, fileName), JSON.stringify(replay, null, 2) + "\n");
      summaryRows.push({
        fileName,
        level_id: level.level_id,
        upstream_name: level.upstream_name,
        difficulty: level.difficulty,
        variant: cfg.variant,
        status: r1.res.status,
        solved: r1.verified.solved,
        moves: movesCount,
        merged_steps: r1.res.mergedSteps ?? null,
        expanded_nodes: r1.res.expandedNodes ?? null,
        solve_ms: r1.solveMs,
        determinism_hash: r1.determinismHash,
        actions_sha256: r1.actionsSha,
        state_sha256: r1.stateSha,
      });
    }
  }

  console.log(JSON.stringify({ total_runs: summaryRows.length, all_double_run_ok: true, rows: summaryRows }, null, 2));
}

main();
