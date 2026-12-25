#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { LEVELS, UPSTREAM_META } from "./levels.mjs";
import { doubleRunVerify, loadGridFromString } from "./adapter.mjs";
import { solvePushMacroAStar, checkLexSortBug } from "./solver.mjs";

function parseArgs(argv) {
  const args = { mode: "bench", outDir: ".", verifyFiles: [], maxExpanded: 800000, timeLimitMs: 30000 };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--mode") args.mode = argv[++i];
    else if (a === "--out-dir") args.outDir = argv[++i];
    else if (a === "--max-expanded") args.maxExpanded = Number(argv[++i]);
    else if (a === "--time-limit-ms") args.timeLimitMs = Number(argv[++i]);
    else if (a === "--verify-files") {
      while (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
        args.verifyFiles.push(argv[++i]);
      }
    }
  }
  return args;
}

function buildRecord({ level, boxCount, agentId, agentTier, solverName, weight, mode, sol, verified, savedVsBase }) {
  const r = verified.run1;
  const now = new Date().toISOString();
  return {
    schema_version: "1.0",
    game_id: "ext_js_ch3cocooh_sokoban",
    commit_sha: UPSTREAM_META.commitShort,
    level_id: level.id,
    rng_seed: 0,
    tick_rate_hz: 1,
    actions: sol.actions,
    final_score: r.finalScore,
    frames_or_moves: r.totalMoves,
    metric_label: "Move-optimal score (10000 - total_moves when solved; higher is better)",
    higher_is_better: true,
    determinism_hash: r.determinismHash,
    agent_id: agentId,
    verified_at: now,
    verified_double_run: verified.match,
    notes: `level=${level.id} (${level.rows}x${level.cols}, ${boxCount} boxes), solved=${r.solved}, moves=${r.totalMoves} (pushes=${r.pushes}, blocked=${r.blockedMoves}, saved_vs_base=${savedVsBase}), optimal_proven=${sol.optimalProven}, lb0=${sol.lowerBoundRoot}, expanded=${sol.expanded}, rng_used=false`,
    extra: {
      upstream_repo: UPSTREAM_META.repo,
      upstream_commit: UPSTREAM_META.commitShort,
      upstream_commit_full: UPSTREAM_META.commitFull,
      upstream_license: UPSTREAM_META.license,
      upstream_shim: UPSTREAM_META.shim,
      level_source: level.source,
      level_name: level.name,
      grid_size: `${level.rows}x${level.cols}`,
      num_boxes: boxCount,
      solved: r.solved,
      rng_used: false,
      total_moves: r.totalMoves,
      effective_moves: r.effectiveMoves,
      pushes: r.pushes,
      blocked_moves: r.blockedMoves,
      boxes_on_goal: r.boxesOnGoal,
      agent_tier: agentTier,
      actions_sha256: r.actionsSha256,
      state_sha256: r.stateSha256,
      determinism_hash: r.determinismHash,
      double_run_match: verified.match,
      solver: solverName,
      weight,
      mode,
      optimal_proven: sol.optimalProven,
      lower_bound_root: sol.lowerBoundRoot,
      expanded_states: sol.expanded,
      solve_elapsed_sec: Number(sol.elapsedSec.toFixed(4)),
      moves_saved_vs_baseline: savedVsBase,
      failure_reason: sol.failureReason,
    },
  };
}

function runBench(args) {
  fs.mkdirSync(args.outDir, { recursive: true });
  console.log("=== Upstream solver.ts lexicographical sort check ===");
  for (const level of LEVELS) {
    const chk = checkLexSortBug(level);
    if (chk.differs) {
      console.log(`  [LEX SORT DIFF] ${level.id}: numeric=[${chk.numericOrder}] vs lex=[${chk.lexOrder}]`);
    }
  }

  console.log("\n=== Running baseline_push_macro_w3 vs tas_astar_move_optimal ===");
  const summary = [];
  for (const level of LEVELS) {
    const boxCount = loadGridFromString(level.raw).getBoxPoints().size;
    const baseSol = solvePushMacroAStar(level, {
      weight: 3,
      mode: "pushes",
      maxExpanded: args.maxExpanded,
      timeLimitMs: args.timeLimitMs,
    });
    const tasSol = solvePushMacroAStar(level, {
      weight: 1,
      mode: "moves",
      maxExpanded: args.maxExpanded,
      timeLimitMs: args.timeLimitMs,
    });

    const baseVer = doubleRunVerify(level, baseSol.actions);
    const tasVer = doubleRunVerify(level, tasSol.actions);
    if (!baseVer.match || !tasVer.match) {
      throw new Error(`Double-run mismatch on ${level.id}`);
    }

    const saved =
      baseSol.solved && tasSol.solved ? baseSol.actions.length - tasSol.actions.length : 0;

    const baseRec = buildRecord({
      level,
      boxCount,
      agentId: "baseline_push_macro_w3",
      agentTier: "baseline",
      solverName: "push_macro_astar_w3_pushes",
      weight: 3,
      mode: "pushes",
      sol: baseSol,
      verified: baseVer,
      savedVsBase: 0,
    });
    const tasRec = buildRecord({
      level,
      boxCount,
      agentId: "tas_astar_move_optimal",
      agentTier: "tas",
      solverName: "push_macro_astar_w1_moves",
      weight: 1,
      mode: "moves",
      sol: tasSol,
      verified: tasVer,
      savedVsBase: saved,
    });

    const baseFile = `ext_js_ch3cocooh_sokoban_${level.id}_baseline_push_macro_w3.json`;
    const tasFile = `ext_js_ch3cocooh_sokoban_${level.id}_tas_astar_move_optimal.json`;
    fs.writeFileSync(path.join(args.outDir, baseFile), JSON.stringify(baseRec) + "\n");
    fs.writeFileSync(path.join(args.outDir, tasFile), JSON.stringify(tasRec) + "\n");

    summary.push({
      level: level.id,
      grid: `${level.rows}x${level.cols}`,
      boxes: boxCount,
      base_solved: baseSol.solved,
      base_moves: baseSol.actions.length,
      base_pushes: baseSol.pushes,
      base_exp: baseSol.expanded,
      tas_solved: tasSol.solved,
      tas_moves: tasSol.actions.length,
      tas_pushes: tasSol.pushes,
      tas_opt: tasSol.optimalProven,
      tas_exp: tasSol.expanded,
      tas_sec: Number(tasSol.elapsedSec.toFixed(4)),
      saved,
      base_hash: baseVer.run1.determinismHash,
      tas_hash: tasVer.run1.determinismHash,
      base_actions_sha: baseVer.run1.actionsSha256,
      tas_actions_sha: tasVer.run1.actionsSha256,
      base_state_sha: baseVer.run1.stateSha256,
      tas_state_sha: tasVer.run1.stateSha256,
    });
    console.log(
      `${level.id} (${level.rows}x${level.cols}, ${boxCount}b): ` +
        `base=${baseSol.solved ? `${baseSol.actions.length}m/${baseSol.pushes}p` : `FAIL(${baseSol.failureReason})`} | ` +
        `tas=${tasSol.solved ? `${tasSol.actions.length}m/${tasSol.pushes}p opt=${tasSol.optimalProven}` : `FAIL(${tasSol.failureReason})`} | ` +
        `saved=${saved} | t=${tasSol.elapsedSec.toFixed(3)}s | exp=${tasSol.expanded}`,
    );
  }
  console.log("\n=== JSON SUMMARY ===");
  console.log(JSON.stringify(summary, null, 2));
}

function runVerify(args) {
  let ok = 0;
  let fail = 0;
  for (const f of args.verifyFiles) {
    const rec = JSON.parse(fs.readFileSync(f, "utf8"));
    const level = LEVELS.find((l) => l.id === rec.level_id);
    if (!level) {
      console.error(`UNKNOWN LEVEL: ${rec.level_id} in ${f}`);
      fail++;
      continue;
    }
    const ver = doubleRunVerify(level, rec.actions);
    const matchAll =
      ver.match &&
      ver.run1.determinismHash === rec.determinism_hash &&
      ver.run1.actionsSha256 === rec.extra?.actions_sha256 &&
      ver.run1.stateSha256 === rec.extra?.state_sha256 &&
      ver.run1.finalScore === rec.final_score &&
      ver.run1.totalMoves === rec.frames_or_moves;
    if (matchAll) {
      ok++;
      console.log(`PASS ${path.basename(f)} moves=${ver.run1.totalMoves} pushes=${ver.run1.pushes} hash=${ver.run1.determinismHash}`);
    } else {
      fail++;
      console.error(`FAIL ${path.basename(f)} mismatch!`);
    }
  }
  console.log(`Verified: ${ok}/${ok + fail} PASS, ${fail} FAIL`);
  if (fail > 0) process.exit(1);
}

const args = parseArgs(process.argv);
if (args.mode === "verify") runVerify(args);
else runBench(args);
