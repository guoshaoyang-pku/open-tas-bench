"use strict";

const fs = require("fs");
const path = require("path");
const { performance } = require("perf_hooks");
const {
  UPSTREAM_REPO,
  UPSTREAM_URL,
  UPSTREAM_LICENSE,
  COMMIT_SHA,
  formatAction,
  createEnv,
  stepAction,
  getPublicState,
  getCanonicalState,
  hashState,
  replayActions,
} = require("./adapter");

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..");
const RUNS_DIR = path.join(REPO_ROOT, "submissions", "runs");

const DEFAULT_WIDTH = 30;
const DEFAULT_HEIGHT = 16;
const DEFAULT_MINES = 99;
const DEFAULT_SEED = Number(process.env.JSMINESWEEPER_SEED || 42);
const LEVEL_ID = "expert-30x16-99m";

function getNeighbors(state, row, col) {
  const result = [];
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dr === 0 && dc === 0) continue;
      const nr = row + dr;
      const nc = col + dc;
      if (nr < 0 || nr >= state.rows || nc < 0 || nc >= state.columns) continue;
      result.push(state.cells[nr * state.columns + nc]);
    }
  }
  return result;
}

function runBaselineRowMajor(config) {
  const t0 = performance.now();
  const env = createEnv(config);
  const startRow = Math.floor(config.height / 2);
  const startCol = Math.floor(config.width / 2);
  stepAction(env, formatAction("R", startRow, startCol));

  while (!getPublicState(env).end) {
    const pub = getPublicState(env);
    const next = pub.cells.find((c) => !c.isRevealed && !c.isFlagged);
    if (!next) break;
    stepAction(env, formatAction("R", next.row, next.col));
  }

  return {
    actions: env.actions.slice(),
    canonical: getCanonicalState(env),
    sha256: hashState(env),
    elapsedMs: Number((performance.now() - t0).toFixed(3)),
    meta: {
      policy: "baseline_rowmajor",
      stuck: false,
      solved: getCanonicalState(env).win,
    },
  };
}

function buildConstraints(pub) {
  const constraints = [];
  for (const cell of pub.cells) {
    if (!cell.isRevealed || cell.weight === 0) continue;
    const neighbors = getNeighbors(pub, cell.row, cell.col);
    const flagged = neighbors.filter((n) => n.isFlagged).length;
    const unrevealed = neighbors.filter((n) => !n.isRevealed && !n.isFlagged);
    if (unrevealed.length === 0) continue;
    constraints.push({
      remaining: cell.weight - flagged,
      cells: unrevealed.map((n) => n.index),
    });
  }
  return constraints;
}

function isSubset(sub, supSet) {
  for (const idx of sub) {
    if (!supSet.has(idx)) return false;
  }
  return true;
}

function choosePureDeductiveMove(pub) {
  const constraints = buildConstraints(pub);

  // 1. Single-cell constraint propagation
  for (const c of constraints) {
    if (c.remaining === 0 && c.cells.length > 0) {
      return { type: "R", index: c.cells[0], rule: "single_safe" };
    }
    if (c.remaining === c.cells.length && c.cells.length > 0) {
      return { type: "F", index: c.cells[0], rule: "single_mine" };
    }
  }

  // 2. Coupled subset propagation (A subset of B)
  for (let i = 0; i < constraints.length; i += 1) {
    const a = constraints[i];
    const setA = new Set(a.cells);
    for (let j = 0; j < constraints.length; j += 1) {
      if (i === j) continue;
      const b = constraints[j];
      if (b.cells.length <= a.cells.length) continue;
      const setB = new Set(b.cells);
      if (!isSubset(a.cells, setB)) continue;
      const diff = b.cells.filter((idx) => !setA.has(idx));
      const remDiff = b.remaining - a.remaining;
      if (remDiff === 0 && diff.length > 0) {
        return { type: "R", index: diff[0], rule: "subset_safe" };
      }
      if (remDiff === diff.length && diff.length > 0) {
        return { type: "F", index: diff[0], rule: "subset_mine" };
      }
    }
  }

  // 3. Global remaining mines check
  const unrevealed = pub.cells.filter((c) => !c.isRevealed && !c.isFlagged);
  if (pub.numberofmines === 0 && unrevealed.length > 0) {
    return { type: "R", index: unrevealed[0].index, rule: "global_safe" };
  }
  if (pub.numberofmines === unrevealed.length && unrevealed.length > 0) {
    return { type: "F", index: unrevealed[0].index, rule: "global_mine" };
  }

  // No pure deductive move available — do NOT guess or peek at hidden mines!
  return null;
}

function runDeductiveSolver(config) {
  const t0 = performance.now();
  const env = createEnv(config);
  const startRow = Math.floor(config.height / 2);
  const startCol = Math.floor(config.width / 2);
  stepAction(env, formatAction("R", startRow, startCol));

  let deducedMoves = 0;
  let flagMoves = 0;
  let revealMoves = 1;
  let stuck = false;
  const ruleCounts = {
    single_safe: 0,
    single_mine: 0,
    subset_safe: 0,
    subset_mine: 0,
    global_safe: 0,
    global_mine: 0,
  };

  while (!getPublicState(env).end) {
    const pub = getPublicState(env);
    const move = choosePureDeductiveMove(pub);
    if (!move) {
      stuck = true;
      break;
    }
    const cell = pub.cells[move.index];
    deducedMoves += 1;
    ruleCounts[move.rule] += 1;
    if (move.type === "F") {
      flagMoves += 1;
    } else {
      revealMoves += 1;
    }
    stepAction(env, formatAction(move.type, cell.row, cell.col));
  }

  const canonical = getCanonicalState(env);
  return {
    actions: env.actions.slice(),
    canonical,
    sha256: hashState(env),
    elapsedMs: Number((performance.now() - t0).toFixed(3)),
    meta: {
      policy: "deductive_pure_no_guess",
      deduced_moves: deducedMoves,
      reveal_moves: revealMoves,
      flag_moves: flagMoves,
      rule_counts: ruleCounts,
      stuck,
      solved: Boolean(canonical.win),
    },
  };
}

function verifyDoubleRun(label, config, runResult) {
  const r1 = replayActions(config, runResult.actions);
  const r2 = replayActions(config, runResult.actions);
  if (r1.sha256 !== runResult.sha256 || r2.sha256 !== r1.sha256) {
    throw new Error(
      `Double-run SHA-256 mismatch for ${label}: ${runResult.sha256} vs ${r1.sha256} vs ${r2.sha256}`,
    );
  }
  return [r1.sha256, r2.sha256];
}

function buildReplayPayload({ config, agentId, runResult, verifiedHashes, notes }) {
  const totalSafe = config.width * config.height - config.mines;
  const won = Boolean(runResult.canonical.win);
  return {
    schema_version: "1.0",
    game_id: "ext_jsminesweeper",
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: config.seed,
    tick_rate_hz: 0,
    actions: runResult.actions,
    final_score: runResult.canonical.safeRevealedCount,
    frames_or_moves: runResult.actions.length,
    metric_label: "safe_cells_revealed (max=381; higher is better)",
    higher_is_better: true,
    determinism_hash: `sha256:${runResult.sha256}`,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_url: UPSTREAM_URL,
      upstream_license: UPSTREAM_LICENSE,
      board: {
        width: config.width,
        height: config.height,
        mines: config.mines,
        total_cells: config.width * config.height,
        total_safe: totalSafe,
      },
      status: runResult.canonical.status,
      solved: won,
      won,
      safe_revealed_count: runResult.canonical.safeRevealedCount,
      revealed_count: runResult.canonical.revealedCount,
      flagged_count: runResult.canonical.flaggedCount,
      exploded_cell: runResult.canonical.explodedCell,
      moves: runResult.actions.length,
      elapsed_ms: runResult.elapsedMs,
      verified_double_run_hashes: verifiedHashes,
      ...runResult.meta,
    },
  };
}

function probeSeeds(startSeed, count) {
  const rows = [];
  for (let s = startSeed; s < startSeed + count; s += 1) {
    const cfg = { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT, mines: DEFAULT_MINES, seed: s };
    const b = runBaselineRowMajor(cfg);
    const d = runDeductiveSolver(cfg);
    rows.push({
      seed: s,
      baseline_safe: b.canonical.safeRevealedCount,
      baseline_moves: b.actions.length,
      baseline_status: b.canonical.status,
      solver_safe: d.canonical.safeRevealedCount,
      solver_moves: d.actions.length,
      solver_deduced: d.meta.deduced_moves,
      solver_status: d.canonical.status,
      solver_stuck: d.meta.stuck,
      solver_solved: d.meta.solved,
      diverged: b.sha256 !== d.sha256,
    });
  }
  console.log(JSON.stringify(rows, null, 2));
}

function main() {
  if (process.argv[2] === "--probe") {
    const startSeed = Number(process.argv[3] || 1);
    const count = Number(process.argv[4] || 15);
    probeSeeds(startSeed, count);
    return;
  }

  const seed = process.argv[2] ? Number(process.argv[2]) : DEFAULT_SEED;
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const config = {
    width: DEFAULT_WIDTH,
    height: DEFAULT_HEIGHT,
    mines: DEFAULT_MINES,
    seed,
  };
  const totalSafe = config.width * config.height - config.mines;

  const baseline = runBaselineRowMajor(config);
  const baselineHashes = verifyDoubleRun("baseline", config, baseline);

  const solver = runDeductiveSolver(config);
  const solverHashes = verifyDoubleRun("solver", config, solver);

  if (baseline.sha256 === solver.sha256) {
    throw new Error(
      `Expected baseline and solver SHA-256 hashes to diverge on seed=${seed}`,
    );
  }

  const baselineFile = path.join(RUNS_DIR, `ext_jsminesweeper_baseline_expert_seed${seed}.json`);
  const solverFile = path.join(RUNS_DIR, `ext_jsminesweeper_deductive_solver_expert_seed${seed}.json`);

  fs.writeFileSync(
    baselineFile,
    JSON.stringify(
      buildReplayPayload({
        config,
        agentId: "baseline-rowmajor",
        runResult: baseline,
        verifiedHashes: baselineHashes,
        notes: `Deterministic row-major baseline starting at (8,15) on Expert 30x16 99-mine board (seed=${seed}): status=${baseline.canonical.status}, solved=${Boolean(baseline.canonical.win)}, safe_revealed=${baseline.canonical.safeRevealedCount}/${totalSafe}, moves=${baseline.actions.length}.`,
      }),
      null,
      2,
    ) + "\n",
    "utf8",
  );

  fs.writeFileSync(
    solverFile,
    JSON.stringify(
      buildReplayPayload({
        config,
        agentId: "deductive-pure-no-guess",
        runResult: solver,
        verifiedHashes: solverHashes,
        notes: `Fair public-state pure deductive solver (single-cell + subset + global rules, no guessing, no peeking) on Expert 30x16 99-mine board (seed=${seed}): status=${solver.canonical.status}, solved=${Boolean(solver.canonical.win)}, stuck=${solver.meta.stuck}, safe_revealed=${solver.canonical.safeRevealedCount}/${totalSafe}, moves=${solver.actions.length}, deduced=${solver.meta.deduced_moves}.`,
      }),
      null,
      2,
    ) + "\n",
    "utf8",
  );

  console.log(
    JSON.stringify(
      {
        seed,
        baseline: {
          file: path.relative(REPO_ROOT, baselineFile),
          status: baseline.canonical.status,
          solved: Boolean(baseline.canonical.win),
          safe_revealed: baseline.canonical.safeRevealedCount,
          moves: baseline.actions.length,
          sha256: baseline.sha256,
        },
        solver: {
          file: path.relative(REPO_ROOT, solverFile),
          status: solver.canonical.status,
          solved: Boolean(solver.canonical.win),
          stuck: solver.meta.stuck,
          safe_revealed: solver.canonical.safeRevealedCount,
          moves: solver.actions.length,
          deduced: solver.meta.deduced_moves,
          rule_counts: solver.meta.rule_counts,
          sha256: solver.sha256,
        },
        diverged: baseline.sha256 !== solver.sha256,
      },
      null,
      2,
    ),
  );
}

if (require.main === module) {
  main();
}
