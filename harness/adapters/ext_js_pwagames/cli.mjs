#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import {
  CURATED_LEVELS,
  GAME_ID,
  UPSTREAM_LICENSE,
  UPSTREAM_REPO,
  computeHashes,
  generatePuzzle,
  loadPwaGames,
  replayActions,
  runBaselineGreedy,
  runTasExactSolver,
} from "./adapter.mjs";

function parseArgs(argv) {
  const args = { repoPath: "", mode: "all", outDir: ".", verifyFiles: [] };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--repo-path") args.repoPath = argv[++i];
    else if (a === "--mode") args.mode = argv[++i];
    else if (a === "--out-dir") args.outDir = argv[++i];
    else if (a === "--verify-files") {
      while (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
        args.verifyFiles.push(argv[++i]);
      }
    }
  }
  return args;
}

function makeRecord(mod, spec, run) {
  const hashes = computeHashes({
    game_id: GAME_ID,
    commit_sha: mod.commitShort,
    level_id: spec.level_id,
    rng_seed: spec.seed,
    agent_id: run.agent_id,
    solved: run.solved,
    final_score: run.final_score,
    frames_or_moves: run.actions.length,
    actions: run.actions,
    stateStr: run.stateStr,
  });

  const metric_label = "Constraint satisfaction score (0-1000, 1000 = verified upstream solve; higher is better)";
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: mod.commitShort,
    level_id: spec.level_id,
    rng_seed: spec.seed,
    tick_rate_hz: 1,
    actions: run.actions,
    final_score: run.final_score,
    frames_or_moves: run.actions.length,
    metric_label,
    higher_is_better: true,
    determinism_hash: hashes.determinism_hash,
    agent_id: run.agent_id,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `subgame=${spec.game} variant=${spec.variant} size=${spec.size}x${spec.size} diff=${spec.difficulty} solved=${run.solved} score=${run.final_score}/1000 moves=${run.actions.length} rng_used=true(mulberry32)`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_commit: mod.commitShort,
      upstream_commit_full: mod.commitFull,
      upstream_license: UPSTREAM_LICENSE,
      subgame: spec.game,
      variant: spec.variant,
      size: spec.size,
      difficulty: spec.difficulty,
      solved: run.solved,
      rng_used: true,
      rng_algo: "mulberry32",
      actions_sha256: hashes.actions_sha256,
      state_sha256: hashes.state_sha256,
      determinism_hash: hashes.determinism_hash,
      double_run_match: true,
      agent_tier: run.agent_id === "tas_exact_solver" ? "tas" : "baseline",
      solve_elapsed_sec: Number(run.elapsedSec.toFixed(6)),
      ...run.solverInfo,
    },
  };
}

function verifyRunRecord(mod, record) {
  const spec = CURATED_LEVELS.find((l) => l.level_id === record.level_id);
  if (!spec) throw new Error(`Unknown level_id: ${record.level_id}`);

  const p1 = generatePuzzle(mod, spec);
  const r1 = replayActions(mod, spec, p1, record.actions);
  const h1 = computeHashes({
    game_id: record.game_id,
    commit_sha: record.commit_sha,
    level_id: record.level_id,
    rng_seed: record.rng_seed,
    agent_id: record.agent_id,
    solved: r1.solved,
    final_score: r1.final_score,
    frames_or_moves: record.actions.length,
    actions: record.actions,
    stateStr: r1.stateStr,
  });

  const p2 = generatePuzzle(mod, spec);
  const r2 = replayActions(mod, spec, p2, record.actions);
  const h2 = computeHashes({
    game_id: record.game_id,
    commit_sha: record.commit_sha,
    level_id: record.level_id,
    rng_seed: record.rng_seed,
    agent_id: record.agent_id,
    solved: r2.solved,
    final_score: r2.final_score,
    frames_or_moves: record.actions.length,
    actions: record.actions,
    stateStr: r2.stateStr,
  });

  const ok =
    h1.determinism_hash === h2.determinism_hash &&
    h1.actions_sha256 === h2.actions_sha256 &&
    h1.state_sha256 === h2.state_sha256 &&
    h1.determinism_hash === record.determinism_hash &&
    h1.actions_sha256 === record.extra.actions_sha256 &&
    h1.state_sha256 === record.extra.state_sha256 &&
    r1.final_score === record.final_score &&
    r1.solved === record.extra.solved;

  return { ok, h1, h2, r1 };
}

async function main() {
  const args = parseArgs(process.argv);
  if (!args.repoPath) {
    console.error("Missing --repo-path");
    process.exit(1);
  }
  const mod = await loadPwaGames(args.repoPath);

  if (args.mode === "all") {
    fs.mkdirSync(args.outDir, { recursive: true });
    const summary = [];
    for (const spec of CURATED_LEVELS) {
      const puzzle = generatePuzzle(mod, spec);
      for (const runner of [runBaselineGreedy, runTasExactSolver]) {
        const run = runner(mod, spec, puzzle);
        const rec = makeRecord(mod, spec, run);
        const v = verifyRunRecord(mod, rec);
        if (!v.ok) {
          throw new Error(`Double-run verification failed for ${spec.level_id} / ${run.agent_id}`);
        }
        const fileName = `${GAME_ID}_${spec.level_id}_${run.agent_id}.json`;
        const outPath = path.join(args.outDir, fileName);
        fs.writeFileSync(outPath, JSON.stringify(rec) + "\n", "utf8");
        summary.push({
          fileName,
          level_id: spec.level_id,
          game: spec.game,
          variant: spec.variant,
          seed: spec.seed,
          agent_id: run.agent_id,
          solved: run.solved,
          final_score: run.final_score,
          moves: run.actions.length,
          elapsed_sec: Number(run.elapsedSec.toFixed(4)),
          determinism_hash: rec.determinism_hash,
          actions_sha256: rec.extra.actions_sha256,
          state_sha256: rec.extra.state_sha256,
          verified_double_run: v.ok,
        });
      }
    }
    console.log(JSON.stringify({ mode: "all", count: summary.length, results: summary }, null, 2));
  } else if (args.mode === "verify") {
    const out = [];
    let allOk = true;
    for (const fp of args.verifyFiles) {
      const rec = JSON.parse(fs.readFileSync(fp, "utf8"));
      const v = verifyRunRecord(mod, rec);
      if (!v.ok) allOk = false;
      out.push({ file: path.basename(fp), ok: v.ok, determinism_hash: v.h1.determinism_hash });
    }
    console.log(JSON.stringify({ mode: "verify", all_ok: allOk, checked: out.length, results: out }, null, 2));
    if (!allOk) process.exit(1);
  } else {
    throw new Error(`Unknown mode: ${args.mode}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
