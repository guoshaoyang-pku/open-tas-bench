import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SCENARIOS } from "./scenarios.mjs";
import { loadJsChessEngine } from "./ts_loader.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const COMMIT_SHA = "25c8a1f077b81999faa78d504c74ec42639903b1";
const UPSTREAM_REPO = "josefjadrny/js-chess-engine";
const UPSTREAM_URL = "https://github.com/josefjadrny/js-chess-engine";
const DEFAULT_SEED = 20261226;
const OUT_DIR = process.env.OUT_DIR || path.resolve(__dirname, "../../../submissions/runs");

const OPPONENT = {
  id: "opp_lv2",
  options: { level: 2, ttSizeMB: 2, randomness: 0, analysis: true },
};

const AGENTS = [
  {
    id: "baseline_lv1",
    tier: "baseline_greedy_d1",
    depth: 1,
    options: { level: 1, ttSizeMB: 0.25, randomness: 0, analysis: true },
  },
  {
    id: "tas_lv4",
    tier: "tas_alpha_beta_lv4",
    depth: 3,
    options: { level: 4, ttSizeMB: 4, randomness: 0, analysis: true },
  },
];

const PIECE_VALUES = {
  P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0,
  p: -100, n: -320, b: -330, r: -500, q: -900, k: 0,
};

function sha256Hex(obj) {
  const s = typeof obj === "string" ? obj : JSON.stringify(obj);
  return "sha256:" + crypto.createHash("sha256").update(s, "utf8").digest("hex");
}

function materialDiff(fen) {
  const board = fen.split(" ")[0];
  let sum = 0;
  for (const ch of board) {
    if (ch in PIECE_VALUES) sum += PIECE_VALUES[ch];
  }
  return sum;
}

function positionKey(fen) {
  return fen.split(" ").slice(0, 4).join(" ");
}

function halfmoveClock(fen) {
  const parts = fen.split(" ");
  return parts.length >= 5 ? parseInt(parts[4], 10) || 0 : 0;
}

function moveToUci(moveObj) {
  const [from, to] = Object.entries(moveObj)[0];
  return `${from.toLowerCase()}${to.toLowerCase()}`;
}

function scoreOutcome(outcome, plies) {
  if (outcome === "win") return 200 - plies;
  if (outcome === "loss") return -(200 - plies);
  return 0;
}

function playMatch(Game, scenario, agentDef, oppDef) {
  const game = new Game(scenario.fen);
  const actions = [];
  const seen = new Map();
  let totalNodes = 0;
  let maxDepth = 0;

  const initKey = positionKey(game.exportFEN());
  seen.set(initKey, 1);

  let outcome = "draw";
  let endReason = "max_plies_draw";
  let plies = 0;

  while (plies < scenario.maxPlies) {
    const status = game.exportJson();
    if (status.isFinished) {
      if (status.checkMate) {
        // Whoever is to move got checkmated.
        const sideToMove = game.exportFEN().split(" ")[1];
        if (sideToMove === "b") {
          outcome = "win";
          endReason = "checkmate_win";
        } else {
          outcome = "loss";
          endReason = "checkmate_loss";
        }
      } else {
        outcome = "draw";
        endReason = status.staleMate ? "stalemate" : "draw";
      }
      break;
    }

    const isWhiteTurn = game.exportFEN().split(" ")[1] === "w";
    const opts = isWhiteTurn ? agentDef.options : oppDef.options;
    const res = game.ai({ ...opts, play: true });
    actions.push(moveToUci(res.move));
    plies += 1;

    if (isWhiteTurn) {
      totalNodes += res.nodesSearched || 0;
      if ((res.depth || 0) > maxDepth) maxDepth = res.depth;
    }

    const fen = game.exportFEN();
    const afterStatus = game.exportJson();
    if (afterStatus.isFinished) {
      if (afterStatus.checkMate) {
        const sideToMove = fen.split(" ")[1];
        if (sideToMove === "b") {
          outcome = "win";
          endReason = "checkmate_win";
        } else {
          outcome = "loss";
          endReason = "checkmate_loss";
        }
      } else {
        outcome = "draw";
        endReason = afterStatus.staleMate ? "stalemate" : "draw";
      }
      break;
    }

    const key = positionKey(fen);
    const count = (seen.get(key) || 0) + 1;
    seen.set(key, count);
    if (count >= 3) {
      outcome = "draw";
      endReason = "threefold_repetition";
      break;
    }
    if (halfmoveClock(fen) >= 100) {
      outcome = "draw";
      endReason = "fifty_move_rule";
      break;
    }
  }

  const finalFen = game.exportFEN();
  return {
    actions,
    outcome,
    endReason,
    plies,
    finalFen,
    finalMaterialDiff: materialDiff(finalFen),
    totalNodes,
    maxDepth,
  };
}

function runOne(Game, scenario, agentDef) {
  const t0 = performance.now();
  const res = playMatch(Game, scenario, agentDef, OPPONENT);
  const elapsedMs = Number((performance.now() - t0).toFixed(2));
  const actionsSha = sha256Hex(res.actions);
  const stateObj = {
    level_id: scenario.id,
    fen: scenario.fen,
    outcome: res.outcome,
    endReason: res.endReason,
    plies: res.plies,
    finalFen: res.finalFen,
    finalMaterialDiff: res.finalMaterialDiff,
  };
  const stateSha = sha256Hex(stateObj);
  const detHash = sha256Hex({
    game_id: "ext_js_chess_engine",
    commit_sha: COMMIT_SHA,
    level_id: scenario.id,
    agent_id: agentDef.id,
    opponent: OPPONENT.id,
    rng_seed: DEFAULT_SEED,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
  });
  return { res, elapsedMs, actionsSha, stateSha, detHash };
}

const { Game } = await loadJsChessEngine();
fs.mkdirSync(OUT_DIR, { recursive: true });

let allVerified = true;
let count = 0;

for (const scenario of SCENARIOS) {
  for (const agentDef of AGENTS) {
    const r1 = runOne(Game, scenario, agentDef);
    const r2 = runOne(Game, scenario, agentDef);
    const ok =
      r1.detHash === r2.detHash &&
      r1.actionsSha === r2.actionsSha &&
      r1.stateSha === r2.stateSha;
    if (!ok) allVerified = false;

    const solved = r1.res.outcome === "win";
    const finalScore = scoreOutcome(r1.res.outcome, r1.res.plies);
    const fname = `ext_js_chess_engine_${scenario.id}_${agentDef.id}.json`;
    const replay = {
      schema_version: "1.0",
      game_id: "ext_js_chess_engine",
      commit_sha: COMMIT_SHA,
      level_id: scenario.id,
      rng_seed: DEFAULT_SEED,
      tick_rate_hz: 0,
      actions: r1.res.actions,
      final_score: finalScore,
      frames_or_moves: r1.res.plies,
      metric_label: "Outcome score (win=200-plies, draw=0, loss=-(200-plies))",
      higher_is_better: true,
      solved,
      determinism_hash: r1.detHash,
      agent_id: agentDef.id,
      verified_at: new Date().toISOString(),
      verified_double_run: ok,
      notes: `Upstream ${UPSTREAM_URL} (MIT, commit ${COMMIT_SHA.slice(0, 12)}). scenario=${scenario.id} (${scenario.category}), agent=${agentDef.id}, opp=${OPPONENT.id}, outcome=${r1.res.outcome} (${r1.res.endReason}), plies=${r1.res.plies}, mat_diff=${r1.res.finalMaterialDiff}, nodes=${r1.res.totalNodes}, max_depth=${r1.res.maxDepth}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_url: UPSTREAM_URL,
        license: "MIT",
        category: scenario.category,
        scenario_name: scenario.name,
        initial_fen: scenario.fen,
        agent_tier: agentDef.tier,
        search_depth: agentDef.depth,
        max_effective_depth: r1.res.maxDepth,
        opponent: OPPONENT.id,
        outcome: r1.res.outcome,
        end_reason: r1.res.endReason,
        solved,
        plies: r1.res.plies,
        max_plies: scenario.maxPlies,
        final_fen: r1.res.finalFen,
        final_material_diff: r1.res.finalMaterialDiff,
        search_nodes: r1.res.totalNodes,
        elapsed_ms: r1.elapsedMs,
        actions_sha256: r1.actionsSha,
        state_sha256: r1.stateSha,
        replay_verified: ok,
      },
    };
    fs.writeFileSync(path.join(OUT_DIR, fname), JSON.stringify(replay, null, 2) + "\n", "utf8");
    count += 1;
    console.log(
      `[${ok ? "OK" : "MISMATCH"}] ${fname} | ${r1.res.outcome} (${r1.res.endReason}) | plies=${r1.res.plies} | score=${finalScore} | mat=${r1.res.finalMaterialDiff} | nodes=${r1.res.totalNodes} | maxD=${r1.res.maxDepth} | ${r1.elapsedMs}ms | det=${r1.detHash}`
    );
  }
}

console.log(`\nSUMMARY: ${count} replays, allVerified=${allVerified}`);
if (!allVerified) process.exit(1);
