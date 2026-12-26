import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Game, buildObstaclesFromJSON, replayActions } from "./game_runtime.mjs";
import { LEVELS } from "./levels.mjs";
import { solveOptimalAStar, solveBaselineGreedyDFS } from "./solver.mjs";

const GAME_ID = "ext_js_ricochet_robots";
const UPSTREAM_REPO = "johnnoel/ricochet-robots-solver";
const UPSTREAM_URL = "https://github.com/johnnoel/ricochet-robots-solver";
const COMMIT_SHA = "438189a9c9b1819ecacc1fe7345ec28b99d656a1";
const LICENSE = "MIT";

const outDir = process.argv[2] || path.resolve("./out_runs");
fs.mkdirSync(outDir, { recursive: true });

function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function makeGame(level) {
  const g = new Game();
  g.board.obstacles = buildObstaclesFromJSON(level.board);
  g.robots = level.robots.map((r) => ({ point: { x: r.x, y: r.y }, colour: r.colour }));
  g.target = { point: { x: level.target.x, y: level.target.y }, colour: level.target.colour };
  return g;
}

const agents = [
  {
    agent_id: "baseline_greedy_dfs",
    label: "baseline_greedy_dfs_d6",
    run: (g) => solveBaselineGreedyDFS(g, { maxDepth: 6, maxExpansions: 12000 }),
  },
  {
    agent_id: "tas_opt_astar",
    label: "tas_opt_astar_flatqueue_shim",
    run: (g) => solveOptimalAStar(g, 800000),
  },
];

const summary = [];
const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

for (const level of LEVELS) {
  for (const agent of agents) {
    const g1 = makeGame(level);
    const t0 = Date.now();
    const r1 = agent.run(g1);
    const elapsedMs = Date.now() - t0;
    const v1 = replayActions(g1, r1.actions);

    // Double-run determinism check
    const g2 = makeGame(level);
    const r2 = agent.run(g2);
    const v2 = replayActions(g2, r2.actions);

    const actionsStr1 = JSON.stringify(r1.actions);
    const actionsStr2 = JSON.stringify(r2.actions);
    const stateStr1 = JSON.stringify(v1.trace);
    const stateStr2 = JSON.stringify(v2.trace);

    if (
      r1.solved !== r2.solved ||
      r1.timedOut !== r2.timedOut ||
      r1.statesExpanded !== r2.statesExpanded ||
      actionsStr1 !== actionsStr2 ||
      stateStr1 !== stateStr2 ||
      v1.solved !== r1.solved ||
      !v1.valid
    ) {
      throw new Error(`Determinism/replay mismatch on ${level.level_id} / ${agent.agent_id}`);
    }

    const actionsHash = sha256(actionsStr1);
    const stateHash = sha256(stateStr1);
    const detPayload = JSON.stringify({
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: level.level_id,
      agent_id: agent.agent_id,
      solved: r1.solved,
      actions_sha256: actionsHash,
      state_sha256: stateHash,
    });
    const detHash = sha256(detPayload);

    const moves = r1.solved ? r1.actions.length : 0;
    const status = r1.solved ? "solved" : r1.timedOut ? "timeout" : "unsolved";
    const filename = `${GAME_ID}_${level.level_id}_${agent.agent_id}.json`;

    const record = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: level.level_id,
      rng_seed: 0,
      tick_rate_hz: 1,
      actions: r1.actions,
      final_score: r1.solved ? moves : 999,
      frames_or_moves: moves,
      metric_label: "moves_to_solve",
      higher_is_better: false,
      determinism_hash: detHash,
      actions_sha256: actionsHash,
      state_sha256: stateHash,
      agent_id: agent.agent_id,
      verified_at: nowIso,
      verified_double_run: true,
      solved: r1.solved,
      notes: `${UPSTREAM_REPO} (${COMMIT_SHA.slice(0, 10)}, ${LICENSE}); level=${level.level_id}, difficulty=${level.difficulty}, agent=${agent.agent_id}, status=${status}, solved=${r1.solved}, moves=${moves}, states_expanded=${r1.statesExpanded}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_url: UPSTREAM_URL,
        upstream_commit: COMMIT_SHA,
        license: LICENSE,
        shim: "flatqueue_shim.mjs (deterministic binary min-heap w/ FIFO tie-break) + perf_now_shim.mjs (zero-clock)",
        board_name: level.board_name,
        target: level.target,
        robot_count: level.robots.length,
        difficulty: level.difficulty,
        status,
        solved: r1.solved,
        timed_out: r1.timedOut,
        states_expanded: r1.statesExpanded,
        solve_ms: elapsedMs,
        replay_valid: v1.valid,
        double_run_verified: true,
      },
    };

    fs.writeFileSync(path.join(outDir, filename), JSON.stringify(record, null, 2) + "\n");
    summary.push({
      file: filename,
      level_id: level.level_id,
      agent_id: agent.agent_id,
      status,
      solved: r1.solved,
      moves: r1.solved ? moves : null,
      states_expanded: r1.statesExpanded,
      solve_ms: elapsedMs,
      det_hash: detHash.slice(0, 19),
      actions_sha256: actionsHash.slice(0, 19),
      state_sha256: stateHash.slice(0, 19),
    });
  }
}

console.log(JSON.stringify(summary, null, 2));
