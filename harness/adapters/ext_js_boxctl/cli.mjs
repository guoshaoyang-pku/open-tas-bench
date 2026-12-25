import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  UPSTREAM_REPO,
  UPSTREAM_LICENSE,
  loadBoxctl,
  replayActions,
  verifyWithUpstreamSession,
  solveMoveOptimalAStar,
} from "./adapter.mjs";

export const DEFAULT_LEVELS = [1, 3, 5, 6, 7, 8, 9, 10, 14, 19];

function parseArgs(argv) {
  const args = {
    repoPath: "",
    mode: "all",
    levels: DEFAULT_LEVELS,
    outDir: ".",
    verifyFiles: [],
    maxExpanded: 2_000_000,
    maxTimeMs: 30_000,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--repo-path") args.repoPath = argv[++i];
    else if (a === "--mode") args.mode = argv[++i];
    else if (a === "--levels") args.levels = argv[++i].split(",").map((x) => Number(x.trim()));
    else if (a === "--out-dir") args.outDir = argv[++i];
    else if (a === "--max-expanded") args.maxExpanded = Number(argv[++i]);
    else if (a === "--max-time-ms") args.maxTimeMs = Number(argv[++i]);
    else if (a === "--verify-files") {
      while (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
        args.verifyFiles.push(argv[++i]);
      }
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  if (!args.repoPath) throw new Error("--repo-path is required");
  return args;
}

function buildRecord({
  engine,
  level,
  agentId,
  agentTier,
  actions,
  replay,
  extra,
  notes,
}) {
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: engine.commitShort,
    level_id: `level_${String(level.id).padStart(2, "0")}`,
    rng_seed: 0,
    tick_rate_hz: 1,
    actions,
    final_score: replay.final_score,
    frames_or_moves: replay.frames_or_moves,
    metric_label: "Move-optimal score (10000 - total_moves when solved; higher is better)",
    higher_is_better: true,
    determinism_hash: replay.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_commit: engine.commitShort,
      upstream_commit_full: engine.commitFull,
      upstream_license: UPSTREAM_LICENSE,
      level_file: "src/levels/campaign.ts",
      level_number: level.id,
      level_name: level.name,
      difficulty: level.difficulty,
      num_boxes: replay.num_boxes,
      par_moves: level.parMoves,
      par_pushes: level.parPushes,
      solved: replay.solved,
      rng_used: false,
      total_moves: replay.total_moves,
      pushes: replay.pushes,
      blocked_moves: replay.blocked_moves,
      boxes_on_goal: replay.boxes_on_goal,
      agent_tier: agentTier,
      actions_sha256: replay.actions_sha256,
      determinism_hash: replay.determinism_hash,
      double_run_match: true,
      ...extra,
    },
  };
}

function doubleVerify(engine, level, actions) {
  const r1 = replayActions(engine, level, actions);
  const r2 = replayActions(engine, level, actions);
  if (r1.determinism_hash !== r2.determinism_hash || r1.final_score !== r2.final_score) {
    throw new Error(`Double-run mismatch on level ${level.id}`);
  }
  const sess = verifyWithUpstreamSession(engine, level, actions);
  if (sess.won !== r1.solved || sess.moves !== r1.total_moves || sess.pushes !== r1.pushes) {
    throw new Error(`Session mismatch on level ${level.id}: ${JSON.stringify(sess)} vs ${JSON.stringify(r1)}`);
  }
  return r1;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const engine = await loadBoxctl(args.repoPath);

  if (args.mode === "verify") {
    let ok = 0;
    for (const fp of args.verifyFiles) {
      const rec = JSON.parse(fs.readFileSync(fp, "utf8"));
      const lvlNum = rec.extra?.level_number ?? Number(String(rec.level_id).replace(/^level_/, ""));
      const level = engine.levelById(lvlNum);
      const r1 = doubleVerify(engine, level, rec.actions);
      if (r1.determinism_hash !== rec.determinism_hash) {
        throw new Error(`Hash mismatch in ${fp}: expected ${rec.determinism_hash}, got ${r1.determinism_hash}`);
      }
      if (r1.final_score !== rec.final_score) {
        throw new Error(`Score mismatch in ${fp}: expected ${rec.final_score}, got ${r1.final_score}`);
      }
      if (r1.actions_sha256 !== rec.extra?.actions_sha256) {
        throw new Error(`actions_sha256 mismatch in ${fp}`);
      }
      ok += 1;
      console.log(`VERIFIED ${path.basename(fp)} score=${r1.final_score} moves=${r1.total_moves} pushes=${r1.pushes} solved=${r1.solved} hash=${r1.determinism_hash.slice(0, 19)}...`);
    }
    console.log(`ALL ${ok}/${args.verifyFiles.length} REPLAYS DOUBLE-RUN VERIFIED`);
    return;
  }

  fs.mkdirSync(args.outDir, { recursive: true });
  const summary = [];

  for (const id of args.levels) {
    const level = engine.levelById(id);
    const parsed = engine.parseLevel(level.map);
    const lvlSlug = `level_${String(level.id).padStart(2, "0")}`;

    // 1. Baseline: upstream built-in push-BFS solver
    const tb0 = performance.now();
    const baseSol = engine.upstreamSolve(parsed, 300_000);
    const baseElapsed = Number(((performance.now() - tb0) / 1000).toFixed(4));
    if (!baseSol) {
      throw new Error(`Upstream baseline solver failed on level ${id}`);
    }
    const baseReplay = doubleVerify(engine, level, baseSol.path);
    const baseRecord = buildRecord({
      engine,
      level,
      agentId: "baseline_upstream_push_bfs",
      agentTier: "baseline",
      actions: baseSol.path,
      replay: baseReplay,
      extra: {
        solver: "upstream_push_bfs",
        optimal_proven: false,
        solve_elapsed_sec: baseElapsed,
      },
      notes: `level=${level.id} "${level.name}" (${level.difficulty}, ${baseReplay.num_boxes} boxes), solved=${baseReplay.solved}, moves=${baseReplay.total_moves} (pushes=${baseReplay.pushes}, blocked=${baseReplay.blocked_moves}), par=${level.parMoves}/${level.parPushes}, solver=upstream_push_bfs, rng_used=false`,
    });
    const baseFile = `${GAME_ID}_${lvlSlug}_baseline_upstream_push_bfs.json`;
    fs.writeFileSync(path.join(args.outDir, baseFile), JSON.stringify(baseRecord) + "\n");

    // 2. TAS: exact move-optimal A* (w = 1.0)
    const tasSol = solveMoveOptimalAStar(engine, level, {
      maxExpanded: args.maxExpanded,
      maxTimeMs: args.maxTimeMs,
      weight: 1.0,
    });
    if (!tasSol.solved) {
      console.log(`WARN level=${level.id} "${level.name}" (${level.difficulty}) TAS not solved: ${tasSol.reason} expanded=${tasSol.expanded_states} t=${tasSol.solve_elapsed_sec}s`);
      summary.push({
        level: level.id,
        name: level.name,
        difficulty: level.difficulty,
        boxes: baseReplay.num_boxes,
        base_moves: baseReplay.total_moves,
        base_pushes: baseReplay.pushes,
        tas_solved: false,
        reason: tasSol.reason,
        expanded: tasSol.expanded_states,
        elapsed: tasSol.solve_elapsed_sec,
      });
      continue;
    }

    const tasReplay = doubleVerify(engine, level, tasSol.actions);
    const tasRecord = buildRecord({
      engine,
      level,
      agentId: "tas_astar_move_optimal",
      agentTier: "tas",
      actions: tasSol.actions,
      replay: tasReplay,
      extra: {
        solver: "astar_move_optimal_w1",
        weight: 1.0,
        optimal_proven: tasSol.optimal_proven,
        optimal_moves: tasReplay.total_moves,
        lower_bound_root: tasSol.lower_bound_root,
        expanded_states: tasSol.expanded_states,
        generated_states: tasSol.generated_states,
        dead_squares_pruned: tasSol.dead_squares_pruned,
        freeze_pruned: tasSol.freeze_pruned,
        solve_elapsed_sec: tasSol.solve_elapsed_sec,
        moves_saved_vs_baseline: baseReplay.total_moves - tasReplay.total_moves,
      },
      notes: `level=${level.id} "${level.name}" (${level.difficulty}, ${tasReplay.num_boxes} boxes), solved=${tasReplay.solved}, moves=${tasReplay.total_moves} (pushes=${tasReplay.pushes}, blocked=${tasReplay.blocked_moves}, saved_vs_base=${baseReplay.total_moves - tasReplay.total_moves}), optimal_proven=${tasSol.optimal_proven}, lb0=${tasSol.lower_bound_root}, expanded=${tasSol.expanded_states}, rng_used=false`,
    });
    const tasFile = `${GAME_ID}_${lvlSlug}_tas_astar_move_optimal.json`;
    fs.writeFileSync(path.join(args.outDir, tasFile), JSON.stringify(tasRecord) + "\n");

    const row = {
      level: level.id,
      name: level.name,
      difficulty: level.difficulty,
      boxes: tasReplay.num_boxes,
      base_moves: baseReplay.total_moves,
      base_pushes: baseReplay.pushes,
      tas_moves: tasReplay.total_moves,
      tas_pushes: tasReplay.pushes,
      saved: baseReplay.total_moves - tasReplay.total_moves,
      optimal_proven: tasSol.optimal_proven,
      lb0: tasSol.lower_bound_root,
      expanded: tasSol.expanded_states,
      elapsed: tasSol.solve_elapsed_sec,
    };
    summary.push(row);
    console.log(JSON.stringify(row));
  }

  console.log("=== SUMMARY ===");
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
