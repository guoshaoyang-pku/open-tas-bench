import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  UPSTREAM_REPO,
  UPSTREAM_LICENSE,
  loadNutSort,
  replayActions,
  solveBaselineGreedy,
  solveOptimalAStar,
} from "./adapter.mjs";

export const DEFAULT_LEVELS = [1, 2, 4, 7, 10, 13, 16, 20];

function parseArgs(argv) {
  const args = {
    repoPath: "",
    mode: "all",
    levels: DEFAULT_LEVELS,
    outDir: ".",
    verifyFiles: [],
    maxExpanded: 2_000_000,
    baselineMaxMoves: 500,
    prune: true,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--repo-path") args.repoPath = argv[++i];
    else if (a === "--mode") args.mode = argv[++i];
    else if (a === "--levels") {
      args.levels = argv[++i]
        .split(",")
        .map((x) => Number(x.trim()))
        .filter((x) => Number.isInteger(x) && x >= 1);
    } else if (a === "--out-dir") args.outDir = argv[++i];
    else if (a === "--max-expanded") args.maxExpanded = Number(argv[++i]);
    else if (a === "--baseline-max-moves") args.baselineMaxMoves = Number(argv[++i]);
    else if (a === "--no-prune") args.prune = false;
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

function levelSlug(id) {
  return `level_${String(id).padStart(2, "0")}`;
}

function buildRecord({ engine, level, agentId, agentTier, actions, replay, extra, notes }) {
  const slug = levelSlug(level.id);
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
    metric_label: "Upstream level score (round(100 * types * min(1, par / moves)); higher is better)",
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
      upstream_level_id: level.id,
      level_types: level.types,
      level_bolts: level.layout.length,
      level_par: level.par,
      capacity: engine.CAPACITY,
      solved: replay.solved,
      rng_used: false,
      moves: replay.moves,
      completed_bolts: replay.completed_bolts,
      max_score: replay.max_score,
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
  const engine = await loadNutSort(args.repoPath);

  if (args.mode === "verify") {
    let ok = 0;
    for (const fp of args.verifyFiles) {
      const rec = JSON.parse(fs.readFileSync(fp, "utf8"));
      const upId = rec.extra?.upstream_level_id ?? Number(rec.level_id.replace("level_", ""));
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
      console.log(
        `VERIFIED ${path.basename(fp)} level=${upId} solved=${r.solved} moves=${r.moves} par=${r.par} score=${r.final_score} hash=${r.determinism_hash.slice(0, 19)}...`
      );
    }
    console.log(`VERIFY_SUMMARY ok=${ok}/${args.verifyFiles.length}`);
    return;
  }

  fs.mkdirSync(args.outDir, { recursive: true });
  const summary = [];

  for (const id of args.levels) {
    const level = engine.levelsById.get(id);
    if (!level) throw new Error(`Unknown level id: ${id}`);
    const slug = levelSlug(id);

    const baseSol = solveBaselineGreedy(engine, level, args.baselineMaxMoves);
    const baseReplay = doubleVerify(engine, level, baseSol.actions);
    const baseFile = `${GAME_ID}_${slug}_baseline_greedy_heuristic.json`;
    const baseRec = buildRecord({
      engine,
      level,
      agentId: "baseline_greedy_heuristic",
      agentTier: "baseline",
      actions: baseSol.actions,
      replay: baseReplay,
      notes: `level=${id} (types=${level.types}, bolts=${level.layout.length}, par=${level.par}), solved=${baseReplay.solved}, moves=${baseReplay.moves}, score=${baseReplay.final_score}/${baseReplay.max_score}, solver=greedy_heuristic, visited=${baseSol.visited}, rng_used=false`,
      extra: {
        solver: "greedy_heuristic_1step",
        optimal_proven: false,
        visited_states: baseSol.visited,
        solve_elapsed_sec: baseSol.elapsedSec,
        failure_reason: baseSol.reason,
      },
    });
    fs.writeFileSync(path.join(args.outDir, baseFile), `${JSON.stringify(baseRec)}\n`);

    const tasSol = solveOptimalAStar(engine, level, {
      maxExpanded: args.maxExpanded,
      prune: args.prune,
    });
    const tasReplay = doubleVerify(engine, level, tasSol.actions);
    const tasFile = `${GAME_ID}_${slug}_tas_astar_optimal_par.json`;
    const saved =
      baseReplay.solved && tasReplay.solved ? baseReplay.moves - tasReplay.moves : null;
    const matchesUpstreamPar = tasSol.ok && tasReplay.moves === level.par;
    const tasRec = buildRecord({
      engine,
      level,
      agentId: "tas_astar_optimal_par",
      agentTier: "tas",
      actions: tasSol.actions,
      replay: tasReplay,
      notes: `level=${id} (types=${level.types}, bolts=${level.layout.length}, par=${level.par}), solved=${tasReplay.solved}, moves=${tasReplay.moves}, score=${tasReplay.final_score}/${tasReplay.max_score}, optimal_proven=${tasSol.optimalProven}, matches_upstream_par=${matchesUpstreamPar}, lb0=${tasSol.lowerBoundRoot}, expanded=${tasSol.expanded}, rng_used=false`,
      extra: {
        solver: "upstream_astar_exact",
        prune: tasSol.prune,
        optimal_proven: tasSol.optimalProven,
        optimal_moves: tasSol.optimalMoves,
        matches_upstream_par: matchesUpstreamPar,
        lower_bound_root: tasSol.lowerBoundRoot,
        expanded_states: tasSol.expanded,
        solve_elapsed_sec: tasSol.elapsedSec,
        moves_saved_vs_baseline: saved,
        failure_reason: tasSol.reason,
      },
    });
    fs.writeFileSync(path.join(args.outDir, tasFile), `${JSON.stringify(tasRec)}\n`);

    summary.push({
      level: id,
      slug,
      types: level.types,
      bolts: level.layout.length,
      par: level.par,
      base_solved: baseReplay.solved,
      base_moves: baseReplay.moves,
      base_score: baseReplay.final_score,
      base_reason: baseSol.reason,
      base_visited: baseSol.visited,
      tas_solved: tasReplay.solved,
      tas_moves: tasReplay.moves,
      tas_score: tasReplay.final_score,
      tas_opt: tasSol.optimalProven,
      matches_par: matchesUpstreamPar,
      lb0: tasSol.lowerBoundRoot,
      tas_exp: tasSol.expanded,
      tas_sec: tasSol.elapsedSec,
      saved,
      base_hash: baseReplay.determinism_hash,
      tas_hash: tasReplay.determinism_hash,
      base_file: baseFile,
      tas_file: tasFile,
    });

    console.log(
      `${slug} (t=${level.types},b=${level.layout.length},par=${level.par}) ` +
        `base=${baseReplay.solved ? baseReplay.moves : "FAIL(" + baseSol.reason + ")"}(s=${baseReplay.final_score}) ` +
        `tas=${tasReplay.solved ? tasReplay.moves : "FAIL"}(s=${tasReplay.final_score},opt=${tasSol.optimalProven},par_ok=${matchesUpstreamPar},exp=${tasSol.expanded},t=${tasSol.elapsedSec}s) saved=${saved}`
    );
  }

  fs.writeFileSync(path.join(args.outDir, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
