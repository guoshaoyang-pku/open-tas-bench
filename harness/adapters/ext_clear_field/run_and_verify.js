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

const DEFAULT_CONFIG = {
  rows: 9,
  columns: 9,
  mines: 10,
  seed: 42,
};
const LEVEL_ID = "standard-9x9-10m";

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
  const startRow = Math.floor(config.rows / 2);
  const startCol = Math.floor(config.columns / 2);
  stepAction(env, formatAction("R", startRow, startCol));

  while (!env.game.isOver) {
    const pub = getPublicState(env);
    const next = pub.cells.find((c) => !c.isRevealed && !c.isFlagged);
    if (!next) break;
    stepAction(env, formatAction("R", next.row, next.column));
  }

  return {
    actions: env.actions.slice(),
    canonical: getCanonicalState(env),
    sha256: hashState(env),
    elapsedMs: Number((performance.now() - t0).toFixed(3)),
    meta: { policy: "baseline_rowmajor" },
  };
}

function buildConstraints(pub) {
  const constraints = [];
  for (const cell of pub.cells) {
    if (!cell.isRevealed || cell.adjacentMines === 0) continue;
    const neighbors = getNeighbors(pub, cell.row, cell.column);
    const flagged = neighbors.filter((n) => n.isFlagged).length;
    const unrevealed = neighbors.filter((n) => !n.isRevealed && !n.isFlagged);
    if (unrevealed.length === 0) continue;
    constraints.push({
      remaining: cell.adjacentMines - flagged,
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

function chooseNextMove(pub) {
  const constraints = buildConstraints(pub);

  // 1. Single-cell constraint propagation
  for (const c of constraints) {
    if (c.remaining === 0 && c.cells.length > 0) {
      return { type: "R", index: c.cells[0], deduced: true, rule: "single_safe" };
    }
    if (c.remaining === c.cells.length && c.cells.length > 0) {
      return { type: "F", index: c.cells[0], deduced: true, rule: "single_mine" };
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
        return { type: "R", index: diff[0], deduced: true, rule: "subset_safe" };
      }
      if (remDiff === diff.length && diff.length > 0) {
        return { type: "F", index: diff[0], deduced: true, rule: "subset_mine" };
      }
    }
  }

  // 3. Global remaining mines check
  const unrevealed = pub.cells.filter((c) => !c.isRevealed && !c.isFlagged);
  if (pub.minesRemaining === 0 && unrevealed.length > 0) {
    return { type: "R", index: unrevealed[0].index, deduced: true, rule: "global_safe" };
  }
  if (pub.minesRemaining === unrevealed.length && unrevealed.length > 0) {
    return { type: "F", index: unrevealed[0].index, deduced: true, rule: "global_mine" };
  }

  // 4. Fallback heuristic: lowest estimated local mine probability
  const defaultProb = unrevealed.length > 0 ? pub.minesRemaining / unrevealed.length : 1;
  const risk = new Map();
  for (const c of constraints) {
    const localProb = c.remaining / c.cells.length;
    for (const idx of c.cells) {
      const prev = risk.get(idx);
      if (prev === undefined || localProb > prev) {
        risk.set(idx, localProb);
      }
    }
  }

  let bestCell = unrevealed[0];
  let bestScore = Infinity;
  for (const cell of unrevealed) {
    const score = risk.has(cell.index) ? risk.get(cell.index) : defaultProb;
    if (score < bestScore) {
      bestScore = score;
      bestCell = cell;
    }
  }
  return { type: "R", index: bestCell.index, deduced: false, rule: "min_risk_guess" };
}

function runDeductiveSolver(config) {
  const t0 = performance.now();
  const env = createEnv(config);
  const startRow = Math.floor(config.rows / 2);
  const startCol = Math.floor(config.columns / 2);
  stepAction(env, formatAction("R", startRow, startCol));

  let deducedMoves = 0;
  let guessMoves = 0;

  while (!env.game.isOver) {
    const pub = getPublicState(env);
    const move = chooseNextMove(pub);
    const cell = pub.cells[move.index];
    if (move.deduced) {
      deducedMoves += 1;
    } else {
      guessMoves += 1;
    }
    stepAction(env, formatAction(move.type, cell.row, cell.column));
  }

  return {
    actions: env.actions.slice(),
    canonical: getCanonicalState(env),
    sha256: hashState(env),
    elapsedMs: Number((performance.now() - t0).toFixed(3)),
    meta: {
      policy: "deductive_constraint_subset_solver",
      deduced_moves: deducedMoves,
      guess_moves: guessMoves,
    },
  };
}

function verifyDoubleRun(label, config, runResult) {
  const r1 = replayActions(config, runResult.actions);
  const r2 = replayActions(config, runResult.actions);
  if (r1.sha256 !== runResult.sha256 || r2.sha256 !== r1.sha256) {
    throw new Error(`Double-run SHA-256 mismatch for ${label}: ${runResult.sha256} vs ${r1.sha256} vs ${r2.sha256}`);
  }
  return [r1.sha256, r2.sha256];
}

function buildReplayPayload({ config, agentId, runResult, verifiedHashes, notes }) {
  const totalSafe = config.rows * config.columns - config.mines;
  const won = runResult.canonical.status === "won";
  return {
    schema_version: "1.0",
    game_id: "ext_clear_field",
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: config.seed,
    tick_rate_hz: 0,
    actions: runResult.actions,
    final_score: won ? 1 : 0,
    frames_or_moves: runResult.actions.length,
    metric_label: "moves (lower is better on win; cleared=1)",
    higher_is_better: false,
    determinism_hash: `sha256:${runResult.sha256}`,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_url: UPSTREAM_URL,
      upstream_license: UPSTREAM_LICENSE,
      board: { rows: config.rows, columns: config.columns, mines: config.mines, total_safe: totalSafe },
      status: runResult.canonical.status,
      won,
      safe_revealed_count: runResult.canonical.safeRevealedCount,
      revealed_count: runResult.canonical.revealedCount,
      flagged_count: runResult.canonical.flaggedCount,
      moves: runResult.actions.length,
      elapsed_ms: runResult.elapsedMs,
      verified_double_run_hashes: verifiedHashes,
      ...runResult.meta,
    },
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const config = { ...DEFAULT_CONFIG };

  const baseline = runBaselineRowMajor(config);
  const baselineHashes = verifyDoubleRun("baseline", config, baseline);

  const solver = runDeductiveSolver(config);
  const solverHashes = verifyDoubleRun("solver", config, solver);

  // Divergence check: ensure baseline and solver produce distinct hashes
  if (baseline.sha256 === solver.sha256) {
    throw new Error("Expected baseline and solver SHA-256 hashes to diverge");
  }

  const baselineFile = path.join(RUNS_DIR, "ext_clear_field_baseline_rowmajor_seed42.json");
  const solverFile = path.join(RUNS_DIR, "ext_clear_field_deductive_solver_seed42.json");

  fs.writeFileSync(
    baselineFile,
    JSON.stringify(
      buildReplayPayload({
        config,
        agentId: "baseline-rowmajor",
        runResult: baseline,
        verifiedHashes: baselineHashes,
        notes: `Deterministic row-major baseline starting at (4,4) on 9x9 10-mine board (seed=42): status=${baseline.canonical.status}, safe_revealed=${baseline.canonical.safeRevealedCount}/71, moves=${baseline.actions.length}.`,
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
        agentId: "deductive-subset-solver",
        runResult: solver,
        verifiedHashes: solverHashes,
        notes: `Fair public-state deductive solver (single-cell + subset + global rules, min-risk fallback) on 9x9 10-mine board (seed=42): status=${solver.canonical.status}, safe_revealed=${solver.canonical.safeRevealedCount}/71, moves=${solver.actions.length}, deduced=${solver.meta.deduced_moves}, guesses=${solver.meta.guess_moves}.`,
      }),
      null,
      2,
    ) + "\n",
    "utf8",
  );

  console.log(JSON.stringify({
    baseline: {
      file: path.relative(REPO_ROOT, baselineFile),
      status: baseline.canonical.status,
      safe_revealed: baseline.canonical.safeRevealedCount,
      moves: baseline.actions.length,
      sha256: baseline.sha256,
    },
    solver: {
      file: path.relative(REPO_ROOT, solverFile),
      status: solver.canonical.status,
      safe_revealed: solver.canonical.safeRevealedCount,
      moves: solver.actions.length,
      deduced: solver.meta.deduced_moves,
      guesses: solver.meta.guess_moves,
      sha256: solver.sha256,
    },
    diverged: baseline.sha256 !== solver.sha256,
  }, null, 2));
}

if (require.main === module) {
  main();
}
