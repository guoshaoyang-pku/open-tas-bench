#!/usr/bin/env node
// CLI runner & double-run verifier for ext_js_sokosolve (yahiaetman/sokosolve).
// Runs baseline Greedy Best-First Search (h=1, g=0) vs exact A* move-optimal (h=1, g=1),
// cross-checks move optimality against BFS, and double-run verifies all replays in Node.js.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CURATED_LEVELS,
  GAME_ID,
  UPSTREAM_COMMIT_FULL,
  UPSTREAM_COMMIT_SHORT,
  UPSTREAM_LICENSE,
  UPSTREAM_REPO,
  doubleRunVerify,
  getLevel,
} from "./adapter.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_BRIDGE = path.join(__dirname, "solve_bridge.py");

function parseArgs(argv) {
  const args = {
    mode: "run",
    lib: "",
    bridge: DEFAULT_BRIDGE,
    outDir: "",
    levels: CURATED_LEVELS.map((l) => l.level_id),
    maxIterations: 2000000,
    capacity: 8000000,
    verifyFiles: [],
    crossCheckBfs: true,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--mode") args.mode = argv[++i];
    else if (a === "--lib") args.lib = argv[++i];
    else if (a === "--bridge") args.bridge = argv[++i];
    else if (a === "--out-dir") args.outDir = argv[++i];
    else if (a === "--levels") args.levels = argv[++i].split(",").map((s) => s.trim()).filter(Boolean);
    else if (a === "--max-iterations") args.maxIterations = Number(argv[++i]);
    else if (a === "--capacity") args.capacity = Number(argv[++i]);
    else if (a === "--no-bfs-check") args.crossCheckBfs = false;
    else if (a === "--verify-files") {
      while (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
        args.verifyFiles.push(argv[++i]);
      }
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return args;
}

function runBridge(bridgePath, libPath, level, algo, hFactor, gFactor, maxIterations, capacity) {
  const flatLevel = level.rows.join("");
  const out = execFileSync(
    "python3",
    [
      bridgePath,
      "--lib",
      libPath,
      "--width",
      String(level.width),
      "--height",
      String(level.height),
      "--level",
      flatLevel,
      "--algo",
      algo,
      "--h-factor",
      String(hFactor),
      "--g-factor",
      String(gFactor),
      "--max-iterations",
      String(maxIterations),
      "--capacity",
      String(capacity),
    ],
    { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 }
  );
  return JSON.parse(out.trim());
}

function buildRecord({ level, agentId, agentTier, solverLabel, bridgeRes, verify, optimalProven, optimalMoves, movesSaved, bfsRes }) {
  const now = new Date().toISOString();
  const r = verify.result;
  const noteParts = [
    `level=${level.level_id} "${level.name}" (${level.width}x${level.height}, ${r.num_boxes} boxes)`,
    `solved=${r.solved}`,
    `moves=${r.total_moves} (pushes=${r.pushes}, blocked=${r.blocked_moves}, saved_vs_base=${movesSaved === null ? "null" : movesSaved})`,
    `optimal_proven=${optimalProven}`,
    `iterations=${bridgeRes.iterations}`,
    `rng_used=false`,
  ];
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: UPSTREAM_COMMIT_SHORT,
    level_id: level.level_id,
    rng_seed: 0,
    tick_rate_hz: 1,
    actions: r.actions,
    final_score: r.final_score,
    frames_or_moves: r.total_moves,
    metric_label: "Move-optimal score (10000 - total_moves when solved; higher is better)",
    higher_is_better: true,
    determinism_hash: r.determinism_hash,
    agent_id: agentId,
    verified_at: now,
    verified_double_run: verify.match,
    notes: noteParts.join(", "),
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_commit: UPSTREAM_COMMIT_SHORT,
      upstream_commit_full: UPSTREAM_COMMIT_FULL,
      upstream_license: UPSTREAM_LICENSE,
      level_file: level.source_file,
      level_name: level.name,
      grid_size: `${level.width}x${level.height}`,
      num_boxes: r.num_boxes,
      solved: r.solved,
      rng_used: false,
      total_moves: r.total_moves,
      effective_moves: r.effective_moves,
      pushes: r.pushes,
      blocked_moves: r.blocked_moves,
      boxes_on_goal: r.boxes_on_goal,
      agent_tier: agentTier,
      actions_sha256: r.actions_sha256,
      state_sha256: r.state_sha256,
      determinism_hash: r.determinism_hash,
      double_run_match: verify.match,
      solver: solverLabel,
      search_iterations: bridgeRes.iterations,
      limit_exceeded: bridgeRes.limit_exceeded,
      solve_elapsed_sec: bridgeRes.elapsed_sec,
      optimal_proven: optimalProven,
      optimal_moves: optimalMoves,
      upstream_expected_moves: level.upstream_expected_moves,
      bfs_cross_check_moves: bfsRes && bfsRes.solved ? bfsRes.actions.length : null,
      bfs_cross_check_iterations: bfsRes ? bfsRes.iterations : null,
      moves_saved_vs_baseline: movesSaved,
    },
  };
}

function main() {
  const args = parseArgs(process.argv);

  if (args.mode === "verify") {
    if (!args.verifyFiles.length) throw new Error("No --verify-files specified");
    let ok = 0;
    let fail = 0;
    for (const f of args.verifyFiles) {
      const data = JSON.parse(fs.readFileSync(f, "utf8"));
      const level = getLevel(data.level_id);
      const v = doubleRunVerify(level, data.actions);
      const exactMatch =
        v.match &&
        v.result.determinism_hash === data.determinism_hash &&
        v.result.actions_sha256 === data.extra.actions_sha256 &&
        v.result.state_sha256 === data.extra.state_sha256 &&
        v.result.final_score === data.final_score &&
        v.result.solved === data.extra.solved;
      if (exactMatch) {
        ok++;
        console.log(`OK   ${path.basename(f)}  det=${v.result.determinism_hash.slice(0, 18)}...  moves=${v.result.total_moves} pushes=${v.result.pushes} solved=${v.result.solved}`);
      } else {
        fail++;
        console.error(`FAIL ${path.basename(f)}`);
      }
    }
    console.log(`VERIFY_SUMMARY: ${ok}/${ok + fail} passed`);
    process.exit(fail === 0 ? 0 : 1);
  }

  if (!args.lib) throw new Error("--lib <path/to/libsokosolve.so> required");
  if (!args.outDir) throw new Error("--out-dir <path> required");
  fs.mkdirSync(args.outDir, { recursive: true });

  const summary = [];
  for (const levelId of args.levels) {
    const level = getLevel(levelId);

    // Baseline: upstream Greedy Best-First Search (h=1, g=0)
    const baseRes = runBridge(args.bridge, args.lib, level, "astar", 1.0, 0.0, args.maxIterations, args.capacity);
    if (!baseRes.valid) throw new Error(`Level ${levelId} failed upstream parse_problem`);
    const baseActions = baseRes.solved ? baseRes.actions.split("") : [];
    const baseVerify = doubleRunVerify(level, baseActions);
    if (!baseVerify.match) throw new Error(`Double-run mismatch on baseline ${levelId}`);

    // TAS: upstream exact admissible A* (h=1, g=1)
    const tasRes = runBridge(args.bridge, args.lib, level, "astar", 1.0, 1.0, args.maxIterations, args.capacity);
    const tasActions = tasRes.solved ? tasRes.actions.split("") : [];
    const tasVerify = doubleRunVerify(level, tasActions);
    if (!tasVerify.match) throw new Error(`Double-run mismatch on TAS ${levelId}`);

    // Optional BFS cross-check for exact move optimality
    let bfsRes = null;
    if (args.crossCheckBfs) {
      bfsRes = runBridge(args.bridge, args.lib, level, "bfs", 0.0, 1.0, args.maxIterations, args.capacity);
    }

    const optimalProven = Boolean(tasRes.solved && !tasRes.limit_exceeded);
    const optimalMoves = optimalProven ? tasVerify.result.total_moves : null;
    const movesSaved =
      baseVerify.result.solved && tasVerify.result.solved
        ? baseVerify.result.total_moves - tasVerify.result.total_moves
        : null;

    if (bfsRes && bfsRes.solved && tasRes.solved && bfsRes.actions.length !== tasRes.actions.length) {
      throw new Error(
        `Optimality mismatch on ${levelId}: A*=${tasRes.actions.length} vs BFS=${bfsRes.actions.length}`
      );
    }
    if (level.upstream_expected_moves !== null && tasRes.solved && tasRes.actions.length !== level.upstream_expected_moves) {
      throw new Error(
        `Upstream expected moves mismatch on ${levelId}: got ${tasRes.actions.length}, expected ${level.upstream_expected_moves}`
      );
    }

    const baseRec = buildRecord({
      level,
      agentId: "baseline_upstream_gbfs",
      agentTier: "baseline",
      solverLabel: "upstream_sokosolve_astar_h1_g0",
      bridgeRes: baseRes,
      verify: baseVerify,
      optimalProven,
      optimalMoves,
      movesSaved: null,
      bfsRes: null,
    });
    const tasRec = buildRecord({
      level,
      agentId: "tas_astar_move_optimal",
      agentTier: "tas",
      solverLabel: "upstream_sokosolve_astar_h1_g1",
      bridgeRes: tasRes,
      verify: tasVerify,
      optimalProven,
      optimalMoves,
      movesSaved,
      bfsRes,
    });

    const baseFile = path.join(args.outDir, `${GAME_ID}_${levelId}_baseline_upstream_gbfs.json`);
    const tasFile = path.join(args.outDir, `${GAME_ID}_${levelId}_tas_astar_move_optimal.json`);
    fs.writeFileSync(baseFile, JSON.stringify(baseRec, null, 2) + "\n");
    fs.writeFileSync(tasFile, JSON.stringify(tasRec, null, 2) + "\n");

    summary.push({
      level_id: levelId,
      grid: `${level.width}x${level.height}`,
      boxes: tasVerify.result.num_boxes,
      base_solved: baseVerify.result.solved,
      base_moves: baseVerify.result.total_moves,
      base_pushes: baseVerify.result.pushes,
      base_iters: baseRes.iterations,
      base_sec: baseRes.elapsed_sec,
      tas_solved: tasVerify.result.solved,
      tas_moves: tasVerify.result.total_moves,
      tas_pushes: tasVerify.result.pushes,
      tas_iters: tasRes.iterations,
      tas_sec: tasRes.elapsed_sec,
      saved: movesSaved,
      bfs_moves: bfsRes && bfsRes.solved ? bfsRes.actions.length : null,
      optimal_proven: optimalProven,
    });
    console.log(
      `${levelId.padEnd(16)} base=${baseVerify.result.solved ? baseVerify.result.total_moves : "FAIL"}(p${baseVerify.result.pushes},i${baseRes.iterations}) ` +
        `tas=${tasVerify.result.solved ? tasVerify.result.total_moves : "FAIL"}(p${tasVerify.result.pushes},i${tasRes.iterations}) ` +
        `saved=${movesSaved} opt=${optimalProven}`
    );
  }
  console.log("SUMMARY_JSON=" + JSON.stringify(summary));
}

main();
