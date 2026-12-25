// v5 TAS verifier & importer for ext_js_hatetris.
// Strict isolation: leaves engine.mjs, harness.mjs, solver.mjs, solver_v2.mjs, solver_v3.mjs, solver_v5.mjs, and all prior runs untouched.
// Usage:
//   node solver_v5.mjs --moves-file <path> --agent-id <id> --out <submission.json> [--elapsed <sec>] [--beam <n>] [--profile <p>] [--do2ply <bool>] [--buckets <n>] [--seed <n>] [--config-note <str>]

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import {
  BAR,
  WELL_DEPTH,
  WELL_WIDTH,
  getLogic,
  encodeHex,
  encodeRaw,
} from "./engine.mjs";

const logic = getLogic();

function sha256(str) {
  return "sha256:" + createHash("sha256").update(str).digest("hex");
}

function hashResult(res) {
  return sha256(
    JSON.stringify({
      score: res.score,
      well: res.well,
      gameOver: res.gameOver,
      piecesPlaced: res.piecesPlaced,
      movesApplied: res.movesApplied,
      pieceSequence: res.pieceSequence,
    })
  );
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
        args[k] = argv[++i];
      } else {
        args[k] = true;
      }
    }
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const movesFile = args["moves-file"];
const outPath = args["out"];
const agentId = args["agent-id"] || "tas_beam_search_v5";
if (!movesFile || !outPath) {
  console.error("Usage: node solver_v5.mjs --moves-file <path> --out <submission.json>");
  process.exit(2);
}

const moves = readFileSync(movesFile, "utf8").trim().split("");
const v1 = logic.replayMoves(moves);
const v2 = logic.replayMoves(moves);
const h1 = hashResult(v1);
const h2 = hashResult(v2);
if (h1 !== h2) {
  throw Error(`Double-run hash mismatch: ${h1} vs ${h2}`);
}

const appliedMoves = moves.slice(0, v1.movesApplied);
const actionsHex = encodeHex(appliedMoves);
const actionsHash = sha256(encodeRaw(appliedMoves));

const extraMeta = {
  search_engine: "cpp_bitboard_omp_2ply_beam_v5",
};
if (args["profile"] !== undefined) extraMeta.search_profile = Number(args["profile"]);
if (args["beam"] !== undefined) extraMeta.beam_width = Number(args["beam"]);
if (args["buckets"] !== undefined) extraMeta.score_buckets = Number(args["buckets"]);
if (args["seed"] !== undefined) extraMeta.search_seed = Number(args["seed"]);
if (args["do2ply"] !== undefined) {
  extraMeta.lookahead_2ply = args["do2ply"] === "true" || args["do2ply"] === true;
}
if (args["config-note"] !== undefined) extraMeta.search_config = String(args["config-note"]);

const sub = {
  schema_version: "1.0",
  game_id: "ext_js_hatetris",
  commit_sha: "ffd85f50",
  level_id: "hatetris_standard_10x20_bar4",
  rng_seed: 0,
  tick_rate_hz: 1,
  actions: appliedMoves,
  final_score: v1.score,
  frames_or_moves: v1.movesApplied,
  metric_label: "Lines cleared under canonical adversarial Hatetris AI (higher is better)",
  higher_is_better: true,
  determinism_hash: h1,
  agent_id: agentId,
  verified_at: new Date().toISOString(),
  verified_double_run: true,
  notes: `${agentId} lines=${v1.score}, pieces=${v1.piecesPlaced}, moves=${v1.movesApplied}, game_over=${v1.gameOver}, replay_hex_len=${actionsHex.length}`,
  extra: {
    game: "hatetris",
    upstream_repo: "https://github.com/qntm/hatetris",
    upstream_commit: "ffd85f505fb3b6a6138ba89cade2e059ebcad7ca",
    license: "MIT",
    well_width: WELL_WIDTH,
    well_depth: WELL_DEPTH,
    bar: BAR,
    solved: v1.score > 0,
    game_over: v1.gameOver,
    pieces_placed: v1.piecesPlaced,
    moves_applied: v1.movesApplied,
    piece_counts: v1.pieceCounts,
    hatetris_replay_hex: actionsHex,
    actions_sha256: actionsHash,
    determinism_hash: h1,
    double_run_hash_match: h1 === h2,
    agent_tier: "tas",
    solve_elapsed_sec: Number(Number(args["elapsed"] || 0).toFixed(3)),
    ...extraMeta,
  },
};

writeFileSync(outPath, JSON.stringify(sub, null, 2) + "\n");
console.log(
  JSON.stringify(
    {
      out: outPath,
      agent_id: sub.agent_id,
      score: sub.final_score,
      pieces_placed: sub.extra.pieces_placed,
      moves_applied: sub.frames_or_moves,
      game_over: sub.extra.game_over,
      lookahead_2ply: sub.extra.lookahead_2ply,
      determinism_hash: sub.determinism_hash,
      actions_sha256: sub.extra.actions_sha256,
      replay_hex_len: sub.extra.hatetris_replay_hex.length,
    },
    null,
    2
  )
);
