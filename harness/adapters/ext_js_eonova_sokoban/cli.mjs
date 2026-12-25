import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  UPSTREAM_REPO,
  UPSTREAM_LICENSE,
  loadEonovaSokoban,
  replayActions,
  solveBaselineWeightedAStar,
  solveMoveOptimalAStar,
} from "./adapter.mjs";

export const DEFAULT_LEVELS = ["1", "2", "3", "4", "5", "8", "9"];

function parseArgs(argv) {
  const args = {
    repoPath: "",
    mode: "all",
    levels: DEFAULT_LEVELS,
    outDir: ".",
    verifyFiles: [],
    solverBin: "",
    maxExpanded: 3_000_000,
    maxTimeMs: 15_000,
    baselineMaxExpanded: 1_500_000,
    baselineMaxTimeMs: 10_000,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--repo-path") args.repoPath = argv[++i];
    else if (a === "--mode") args.mode = argv[++i];
    else if (a === "--levels") args.levels = argv[++i].split(",").map((x) => x.trim()).filter(Boolean);
    else if (a === "--out-dir") args.outDir = argv[++i];
    else if (a === "--solver-bin") args.solverBin = argv[++i];
    else if (a === "--max-expanded") args.maxExpanded = Number(argv[++i]);
    else if (a === "--max-time-ms") args.maxTimeMs = Number(argv[++i]);
    else if (a === "--baseline-max-expanded") args.baselineMaxExpanded = Number(argv[++i]);
    else if (a === "--baseline-max-time-ms") args.baselineMaxTimeMs = Number(argv[++i]);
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

function levelSlug(level) {
  return `level_${level.id.padStart(2, "0")}_${level.name}`;
}

function serializeGrid(level) {
  const h = level.scene.length;
  const w = level.scene[0].length;
  return `${w} ${h}\n${level.scene.map((r) => r.join(" ")).join("\n")}\n`;
}

function runNativeSolver(solverBin, level, weight, mode, maxExpanded, maxTimeMs) {
  const raw = execFileSync(
    solverBin,
    [String(weight), mode, String(maxExpanded), String(maxTimeMs)],
    { input: serializeGrid(level), encoding: "utf8" }
  ).trim();
  const parts = raw.split(/\s+/);
  const kv = {};
  for (let i = 1; i < parts.length; i += 1) {
    const eq = parts[i].indexOf("=");
    if (eq > 0) kv[parts[i].slice(0, eq)] = parts[i].slice(eq + 1);
  }
  if (parts[0] === "OK") {
    const actions = (kv.actions ?? "").split("").filter(Boolean);
    return {
      ok: true,
      actions,
      optimalProven: kv.opt === "1",
      pushes: Number(kv.pushes ?? 0),
      lowerBoundRoot: Number(kv.lb0 ?? -1),
      expanded: Number(kv.exp ?? 0),
      elapsedSec: Number(Number(kv.sec ?? 0).toFixed(4)),
      weight: Number(weight),
      mode,
      reason: null,
    };
  }
  return {
    ok: false,
    actions: [],
    optimalProven: false,
    pushes: 0,
    lowerBoundRoot: Number(kv.lb0 ?? -1),
    expanded: Number(kv.exp ?? 0),
    elapsedSec: Number(Number(kv.sec ?? 0).toFixed(4)),
    weight: Number(weight),
    mode,
    reason: "budget_exceeded",
  };
}

function buildRecord({ engine, level, agentId, agentTier, actions, replay, extra, notes }) {
  const slug = levelSlug(level);
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: engine.commitShort,
    level_id: slug,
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
      level_file: level.relFile,
      level_name: level.name,
      upstream_level_id: level.id,
      grid_size: `${replay.w}x${replay.h}`,
      num_boxes: replay.num_boxes,
      solved: replay.solved,
      rng_used: false,
      total_moves: replay.total_moves,
      effective_moves: replay.effective_moves,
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
  return r1;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const engine = await loadEonovaSokoban(args.repoPath);

  if (args.mode === "verify") {
    let ok = 0;
    for (const fp of args.verifyFiles) {
      const rec = JSON.parse(fs.readFileSync(fp, "utf8"));
      const upId = String(rec.extra?.upstream_level_id ?? "");
      const level = engine.levelsById.get(upId);
      if (!level) throw new Error(`Unknown level ${upId} in ${fp}`);
      const r = doubleVerify(engine, level, rec.actions);
      if (r.determinism_hash !== rec.determinism_hash) {
        throw new Error(`Hash mismatch in ${fp}: ${r.determinism_hash} != ${rec.determinism_hash}`);
      }
      if (r.final_score !== rec.final_score) {
        throw new Error(`Score mismatch in ${fp}: ${r.final_score} != ${rec.final_score}`);
      }
      if (r.frames_or_moves !== rec.frames_or_moves) {
        throw new Error(`Moves mismatch in ${fp}: ${r.frames_or_moves} != ${rec.frames_or_moves}`);
      }
      ok += 1;
      console.log(`VERIFIED ${path.basename(fp)} level=${upId}(${level.name}) solved=${r.solved} moves=${r.total_moves} pushes=${r.pushes} hash=${r.determinism_hash.slice(0, 19)}...`);
    }
    console.log(`VERIFY_SUMMARY ok=${ok}/${args.verifyFiles.length}`);
    return;
  }

  fs.mkdirSync(args.outDir, { recursive: true });
  const summary = [];

  for (const levelId of args.levels) {
    const level = engine.levelsById.get(String(levelId));
    if (!level) throw new Error(`Unknown level id: ${levelId}`);
    const slug = levelSlug(level);

    // Baseline: push-macro weighted A* (w=3, pushes) if solverBin provided, else JS weighted A* (w=4)
    const baseSol = args.solverBin
      ? runNativeSolver(args.solverBin, level, 3, "pushes", args.baselineMaxExpanded, args.baselineMaxTimeMs)
      : solveBaselineWeightedAStar(engine, level, {
          weight: 4,
          maxExpanded: args.baselineMaxExpanded,
          maxTimeMs: args.baselineMaxTimeMs,
        });
    const baseAgentId = args.solverBin ? "baseline_push_macro_w3" : "baseline_weighted_astar_w4";
    const baseReplay = doubleVerify(engine, level, baseSol.actions);
    const baseFile = `${GAME_ID}_${slug}_${baseAgentId}.json`;
    const baseRec = buildRecord({
      engine,
      level,
      agentId: baseAgentId,
      agentTier: "baseline",
      actions: baseSol.actions,
      replay: baseReplay,
      notes: `level=${level.id} "${level.name}" (${baseReplay.w}x${baseReplay.h}, ${baseReplay.num_boxes} boxes), solved=${baseReplay.solved}, moves=${baseReplay.total_moves} (pushes=${baseReplay.pushes}, blocked=${baseReplay.blocked_moves}), solver=${baseAgentId}, expanded=${baseSol.expanded}, rng_used=false`,
      extra: {
        solver: baseAgentId,
        weight: baseSol.weight ?? 4,
        optimal_proven: false,
        lower_bound_root: baseSol.lowerBoundRoot,
        expanded_states: baseSol.expanded,
        solve_elapsed_sec: baseSol.elapsedSec,
        failure_reason: baseSol.reason,
      },
    });
    fs.writeFileSync(path.join(args.outDir, baseFile), `${JSON.stringify(baseRec)}\n`);

    // TAS: exact move-optimal A* (w=1, moves); if budget exceeded with native solver,
    // also probe w=1 push-optimal proof and w=3 move-minimizing push-macro A*.
    let tasSol;
    let pushOptProven = false;
    let minPushesProven = null;
    if (args.solverBin) {
      tasSol = runNativeSolver(args.solverBin, level, 1, "moves", args.maxExpanded, args.maxTimeMs);
      if (!tasSol.ok) {
        const pushOpt = runNativeSolver(args.solverBin, level, 1, "pushes", args.maxExpanded, args.maxTimeMs);
        if (pushOpt.ok) {
          pushOptProven = true;
          minPushesProven = pushOpt.pushes;
        }
        const w3m = runNativeSolver(args.solverBin, level, 3, "moves", args.maxExpanded, args.maxTimeMs);
        if (w3m.ok) {
          tasSol = w3m;
        }
      } else {
        pushOptProven = false;
      }
    } else {
      tasSol = solveMoveOptimalAStar(engine, level, {
        maxExpanded: args.maxExpanded,
        maxTimeMs: args.maxTimeMs,
        weight: 1,
      });
    }

    const tasReplay = doubleVerify(engine, level, tasSol.actions);
    const tasFile = `${GAME_ID}_${slug}_tas_astar_move_optimal.json`;
    const saved =
      baseReplay.solved && tasReplay.solved ? baseReplay.total_moves - tasReplay.total_moves : null;
    const solverLabel = args.solverBin
      ? `push_macro_astar_w${tasSol.weight}_${tasSol.mode}`
      : "astar_move_optimal_w1";

    const tasRec = buildRecord({
      engine,
      level,
      agentId: "tas_astar_move_optimal",
      agentTier: "tas",
      actions: tasSol.actions,
      replay: tasReplay,
      notes: `level=${level.id} "${level.name}" (${tasReplay.w}x${tasReplay.h}, ${tasReplay.num_boxes} boxes), solved=${tasReplay.solved}, moves=${tasReplay.total_moves} (pushes=${tasReplay.pushes}, blocked=${tasReplay.blocked_moves}, saved_vs_base=${saved}), optimal_proven=${tasSol.optimalProven}, push_optimal_proven=${pushOptProven}, lb0=${tasSol.lowerBoundRoot}, expanded=${tasSol.expanded}, rng_used=false`,
      extra: {
        solver: solverLabel,
        weight: tasSol.weight ?? 1,
        optimal_proven: tasSol.optimalProven,
        optimal_moves: tasSol.optimalProven ? tasReplay.total_moves : null,
        push_optimal_proven: pushOptProven,
        min_pushes_proven: minPushesProven,
        lower_bound_root: tasSol.lowerBoundRoot,
        expanded_states: tasSol.expanded,
        solve_elapsed_sec: tasSol.elapsedSec,
        moves_saved_vs_baseline: saved,
        failure_reason: tasSol.reason,
      },
    });
    fs.writeFileSync(path.join(args.outDir, tasFile), `${JSON.stringify(tasRec)}\n`);

    summary.push({
      level: level.id,
      name: level.name,
      grid: `${baseReplay.w}x${baseReplay.h}`,
      boxes: baseReplay.num_boxes,
      base_solved: baseReplay.solved,
      base_moves: baseReplay.total_moves,
      base_pushes: baseReplay.pushes,
      base_exp: baseSol.expanded,
      tas_solved: tasReplay.solved,
      tas_moves: tasReplay.total_moves,
      tas_pushes: tasReplay.pushes,
      tas_opt: tasSol.optimalProven,
      tas_push_opt: pushOptProven,
      tas_min_pushes: minPushesProven,
      tas_solver: solverLabel,
      tas_lb0: tasSol.lowerBoundRoot,
      tas_exp: tasSol.expanded,
      tas_sec: tasSol.elapsedSec,
      saved,
      base_hash: baseReplay.determinism_hash,
      tas_hash: tasReplay.determinism_hash,
      base_file: baseFile,
      tas_file: tasFile,
    });
    console.log(
      `${slug.padEnd(16)} base=${baseReplay.solved ? baseReplay.total_moves : "FAIL"}(p=${baseReplay.pushes},exp=${baseSol.expanded}) tas=${tasReplay.solved ? tasReplay.total_moves : "FAIL"}(p=${tasReplay.pushes},opt=${tasSol.optimalProven},pOpt=${pushOptProven},exp=${tasSol.expanded},t=${tasSol.elapsedSec}s) saved=${saved}`
    );
  }

  fs.writeFileSync(path.join(args.outDir, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
