"use strict";

const { spawn } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { performance } = require("perf_hooks");
const readline = require("readline");
const {
  UPSTREAM_REPO,
  PINNED_SHA,
  CODE_TO_DIR,
  loadUpstreamScripts,
  createEnv,
  replayTape,
} = require("../ext_2048/adapter");

const REPO_ROOT = path.resolve(__dirname, "../../..");
const RUNS_DIR = path.join(REPO_ROOT, "submissions", "runs");
const SUMMARY_PATH = path.join(__dirname, "summary.json");
const REF_ADAPTER_DIR = path.resolve(__dirname, "../ext_2048_expectimax_d5");
const SOLVER_BIN = path.join(REF_ADAPTER_DIR, "solver");

const SEEDS = [42, 99];
const TARGET_TILE = 32768;
const INTERMEDIATE_TILE = 16384;
const MAX_MOVES = 40000;
const DEPTH = 5;
const D5_EMPTY_MAX = 5;
const CPROB_THRESH = 0.0001;
const TT_SIZE = 1 << 22;
const PROGRESS_EVERY = 2000;

function ensureSolverExists() {
  if (!fs.existsSync(SOLVER_BIN)) {
    throw new Error(
      `Read-only reference solver binary missing: ${SOLVER_BIN}`
    );
  }
}

function boardToHex(board) {
  let lo = 0;
  let hi = 0;
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 4; x++) {
      const v = board[y][x];
      const rank = v > 0 ? Math.min(Math.round(Math.log2(v)), 15) : 0;
      lo = (lo | (rank << (y * 16 + x * 4))) >>> 0;
    }
  }
  for (let y = 2; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const v = board[y][x];
      const rank = v > 0 ? Math.min(Math.round(Math.log2(v)), 15) : 0;
      hi = (hi | (rank << ((y - 2) * 16 + x * 4))) >>> 0;
    }
  }
  return hi.toString(16).padStart(8, "0") + lo.toString(16).padStart(8, "0");
}

function sha256Of(data) {
  return crypto.createHash("sha256").update(data).digest("hex");
}

class SolverClient {
  constructor() {
    this.proc = spawn(SOLVER_BIN, [String(D5_EMPTY_MAX), String(CPROB_THRESH)], {
      stdio: ["pipe", "pipe", "inherit"],
    });
    this.rl = readline.createInterface({ input: this.proc.stdout });
    this.waiters = [];
    this.rl.on("line", (line) => {
      const w = this.waiters.shift();
      if (w) w.resolve(line.trim());
    });
    this.proc.on("exit", (code) => {
      while (this.waiters.length > 0) {
        this.waiters.shift().reject(new Error(`solver exited with code ${code}`));
      }
    });
  }

  send(cmd) {
    return new Promise((resolve, reject) => {
      this.waiters.push({ resolve, reject });
      this.proc.stdin.write(cmd + "\n");
    });
  }

  async reset() {
    await this.send("R");
  }

  async chooseMove(board) {
    const line = await this.send(boardToHex(board));
    const parts = line.split(/\s+/);
    return {
      dirCode: Number(parts[0]),
      depth: Number(parts[1]),
      nodes: Number(parts[2]),
      ttHits: Number(parts[3]),
      pruned: Number(parts[4]),
    };
  }

  close() {
    this.proc.stdin.end();
    this.rl.close();
  }
}

async function runSeed(seed, scripts, solver) {
  await solver.reset();
  let nodesEvaluated = 0;
  let ttHits = 0;
  let prunedBranches = 0;
  let depth5Moves = 0;
  let depth4Moves = 0;
  let reached16384Move = null;
  let reached16384Score = null;

  const t0 = performance.now();
  const env = createEnv({ seed, keepPlayingAfterWin: true, scripts });
  const actions = [];
  let solveMove = null;
  let endReason = "move_budget";

  for (let move = 0; move < MAX_MOVES; move++) {
    if (env.isTerminated()) {
      endReason = "game_over";
      break;
    }
    const resChoice = await solver.chooseMove(env.getBoard());
    nodesEvaluated += resChoice.nodes;
    ttHits += resChoice.ttHits;
    prunedBranches += resChoice.pruned;
    if (resChoice.depth === 5) depth5Moves++;
    else depth4Moves++;

    if (resChoice.dirCode < 0) {
      endReason = "no_legal_move";
      break;
    }
    const dir = CODE_TO_DIR[resChoice.dirCode];
    const res = env.step(dir);
    if (!res.moved) {
      endReason = "no_op_move";
      break;
    }
    actions.push(dir);

    const maxTile = env.getMaxTile();
    if (reached16384Move === null && maxTile >= INTERMEDIATE_TILE) {
      reached16384Move = actions.length;
      reached16384Score = Number(env.getScore());
      const secNow = ((performance.now() - t0) / 1000).toFixed(2);
      console.log(
        `  [seed=${seed}] milestone 16384 at move=${reached16384Move} score=${reached16384Score} elapsed=${secNow}s (continuing toward ${TARGET_TILE}/game_over)`
      );
    }

    if (actions.length % PROGRESS_EVERY === 0) {
      const secNow = ((performance.now() - t0) / 1000).toFixed(2);
      console.log(
        `  [seed=${seed}] move=${actions.length} max_tile=${maxTile} score=${env.getScore()} empty=${env.getEmptyCount()} elapsed=${secNow}s`
      );
    }

    if (solveMove === null && maxTile >= TARGET_TILE) {
      solveMove = actions.length;
      endReason = "target_32768_reached";
      break;
    }
    if (env.isTerminated()) {
      endReason = "game_over";
      break;
    }
  }

  const t1 = performance.now();
  const elapsedSec = Math.max((t1 - t0) / 1000, 1e-6);

  // Double-run verification on two fresh independent Node vm contexts
  const v1 = replayTape(seed, actions, { keepPlayingAfterWin: true, scripts });
  const v2 = replayTape(seed, actions, { keepPlayingAfterWin: true, scripts });

  const match =
    v1.hash === v2.hash &&
    v1.score === v2.score &&
    v1.max_tile === v2.max_tile &&
    v1.over === v2.over &&
    v1.won === v2.won &&
    v1.empty_cells === v2.empty_cells &&
    v1.score === env.getScore();

  if (!match) {
    throw new Error(
      `Double-run determinism check FAILED for seed=${seed}: v1=${v1.hash}, v2=${v2.hash}`
    );
  }

  const solved = v1.max_tile >= TARGET_TILE;
  const actionsSha = `sha256:${sha256Of(JSON.stringify(actions))}`;
  const detHash = `sha256:${v1.hash}`;
  const movesPerSec = Number((actions.length / elapsedSec).toFixed(2));
  const nodesPerSec = Number((nodesEvaluated / elapsedSec).toFixed(0));
  const verifiedAt = new Date().toISOString();
  const replayRelPath = `submissions/runs/ext_2048_expectimax_d5_cont_seed${seed}.json`;
  const outPath = path.join(REPO_ROOT, replayRelPath);

  const record = {
    schema_version: "1.0",
    game_id: "ext_2048_expectimax_d5_cont",
    commit_sha: PINNED_SHA,
    level_id: "standard-4x4-target-32768",
    rng_seed: seed,
    tick_rate_hz: 0.0,
    actions,
    final_score: Number(v1.score),
    frames_or_moves: actions.length,
    metric_label: "score",
    higher_is_better: true,
    determinism_hash: detHash,
    agent_id: "expectimax_d5_bitboard_tt_cont",
    agent_tier: "solver",
    verified_at: verifiedAt,
    verified_double_run: true,
    notes:
      "Continuation run reusing read-only ext_2048_expectimax_d5 compiled C solver (adaptive depth 5 when empty_cells <= 5, depth 4 otherwise, cprob=0.0001, 4M-entry generation-stamped TT, 64-bit bitboard) past the 16384 tile toward 32768 or true game over on unmodified gabrielecirulli/2048 (keepPlayingAfterWin=true, max_moves=40000). Honestly records solved=true iff max_tile >= 32768.",
    extra: {
      solved,
      target_tile: TARGET_TILE,
      solve_move: solveMove,
      reached_16384_move: reached16384Move,
      reached_16384_score: reached16384Score,
      end_reason: endReason,
      max_tile: v1.max_tile,
      moves: actions.length,
      empty_cells: v1.empty_cells,
      over: v1.over,
      won_2048: v1.won,
      keep_playing_after_win: true,
      search_depth: DEPTH,
      d5_empty_max: D5_EMPTY_MAX,
      depth_5_moves: depth5Moves,
      depth_4_moves: depth4Moves,
      cprob_thresh: CPROB_THRESH,
      tt_size: TT_SIZE,
      reused_solver_bin: "harness/adapters/ext_2048_expectimax_d5/solver",
      nodes_evaluated: nodesEvaluated,
      nodes_per_sec: nodesPerSec,
      tt_hits: ttHits,
      pruned_branches: prunedBranches,
      policy: "expectimax_d5_bitboard_tt_cont",
      heuristic: "nneonneo_corner_lookup_fast",
      upstream_repo: UPSTREAM_REPO,
      upstream_license: "MIT",
      rng_algo: "mulberry32",
      actions_sha256: actionsSha,
      elapsed_sec: Number(elapsedSec.toFixed(4)),
      throughput_moves_per_sec: movesPerSec,
      verified_double_run_hashes: [v1.hash, v2.hash],
    },
  };

  fs.writeFileSync(outPath, JSON.stringify(record, null, 2) + "\n", "utf8");

  return {
    name: `expectimax_d5_cont_seed${seed}`,
    agent_id: "expectimax_d5_bitboard_tt_cont",
    agent_tier: "solver",
    policy: "expectimax_d5_bitboard_tt_cont",
    seed,
    replay_file: replayRelPath,
    solved,
    end_reason: endReason,
    solve_move: solveMove,
    reached_16384_move: reached16384Move,
    reached_16384_score: reached16384Score,
    won_2048: v1.won,
    over: v1.over,
    max_tile: v1.max_tile,
    final_score: Number(v1.score),
    frames_or_moves: actions.length,
    empty_cells: v1.empty_cells,
    depth_5_moves: depth5Moves,
    depth_4_moves: depth4Moves,
    nodes_evaluated: nodesEvaluated,
    nodes_per_sec: nodesPerSec,
    tt_hits: ttHits,
    pruned_branches: prunedBranches,
    actions_sha256: actionsSha,
    determinism_hash: detHash,
    verified_double_run: true,
    elapsed_sec: Number(elapsedSec.toFixed(4)),
    throughput_moves_per_sec: movesPerSec,
  };
}

async function main() {
  ensureSolverExists();
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const scripts = loadUpstreamScripts();
  const solver = new SolverClient();
  const runs = [];

  try {
    for (const seed of SEEDS) {
      const r = await runSeed(seed, scripts, solver);
      runs.push(r);
      console.log(
        `[seed=${seed}] solved=${r.solved} end=${r.end_reason} max_tile=${r.max_tile} score=${r.final_score} moves=${r.frames_or_moves} (16384@${r.reached_16384_move}, d5=${r.depth_5_moves}/d4=${r.depth_4_moves}) nodes=${r.nodes_evaluated} (${r.nodes_per_sec} nodes/s) tt_hits=${r.tt_hits} pruned=${r.pruned_branches} elapsed=${r.elapsed_sec}s hash=${r.determinism_hash}`
      );
    }
  } finally {
    solver.close();
  }

  const summary = {
    game_id: "ext_2048_expectimax_d5_cont",
    upstream_repo: UPSTREAM_REPO,
    commit_sha: PINNED_SHA,
    upstream_license: "MIT",
    reused_adapter: "harness/adapters/ext_2048/adapter.js (read-only)",
    reused_solver: "harness/adapters/ext_2048_expectimax_d5/ (read-only)",
    level_id: "standard-4x4-target-32768",
    solver: {
      agent_id: "expectimax_d5_bitboard_tt_cont",
      search_depth: DEPTH,
      d5_empty_max: D5_EMPTY_MAX,
      cprob_thresh: CPROB_THRESH,
      search_structure:
        "adaptive max->chance x5 (empty<=5) or x4 (empty>=6) -> eval with uniform cprob>=0.0001 pruning",
      transposition_table:
        "4,194,304-entry (2^22) open-addressed generation-stamped TT (keyed on 64-bit board + depth)",
      board_representation:
        "64-bit uint64_t bitboard (4-bit tile exponents 0..15, max tile 32768) with 65536-entry row lookup tables and bit-trick transpose64",
      heuristic:
        "nneonneo row+col lookup + rotation-invariant corner bonus: empty (270), merges (700), monotonicity^4 (-47), sum^3.5 (-11), corner_max (50*r^2), lost_penalty (200000)",
    },
    win_condition: {
      description:
        "Strict hard clear target: continue past 16384 toward the 32768 tile (or true game over) on standard 4x4 2048 (keepPlayingAfterWin=true, max_moves=40000). Honest solved=false whenever 32768 is not reached.",
      target_tile: TARGET_TILE,
      keep_playing_after_win: true,
      max_moves_budget: MAX_MOVES,
    },
    seeds: SEEDS,
    tick_rate_hz: 0,
    generated_at: new Date().toISOString(),
    runs,
  };

  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + "\n", "utf8");
  console.log(`\nWrote summary to ${SUMMARY_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
