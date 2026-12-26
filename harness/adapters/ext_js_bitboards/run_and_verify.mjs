import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bitboardMetadata, playMatch } from "./engine.mjs";
import { SCENARIOS } from "./scenarios.mjs";
import { AGENTS, DEFAULT_SEED, OPPONENT_ID, makeOpponent } from "./solver.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GAME_ID = "ext_js_bitboards";
const COMMIT_SHA = "fe88c5c448b2642f42575a77176c4b331ad1db25";
const UPSTREAM_REPO = "cdag22/BitBoards";
const UPSTREAM_URL = "https://github.com/cdag22/BitBoards";
const OUT_DIR = process.env.OUT_DIR || path.resolve(__dirname, "../../../submissions/runs");

function sha256Hex(obj) {
  const s = typeof obj === "string" ? obj : JSON.stringify(obj);
  return "sha256:" + crypto.createHash("sha256").update(s, "utf8").digest("hex");
}

function scoreOutcome(outcome, plies) {
  // Faster wins score higher; draws score 0; slower losses score less negatively.
  if (outcome === "win") return 100 - plies;
  if (outcome === "loss") return -(100 - plies);
  return 0;
}

function runOne(scenario, agentDef) {
  const t0 = performance.now();
  const res = playMatch(scenario, agentDef.create(), makeOpponent(), scenario.maxPlies);
  const elapsedMs = Number((performance.now() - t0).toFixed(2));
  const actionsSha = sha256Hex(res.actions);
  const stateObj = {
    level_id: scenario.id,
    initial_board: res.initialBoard,
    outcome: res.outcome,
    end_reason: res.endReason,
    plies: res.plies,
    stones_total: res.stonesTotal,
    final_board: res.finalBoard,
    p1_bitboard: res.p1Bitboard,
    p2_bitboard: res.p2Bitboard,
  };
  const stateSha = sha256Hex(stateObj);
  const detHash = sha256Hex({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.id,
    agent_id: agentDef.id,
    opponent: OPPONENT_ID,
    rng_seed: DEFAULT_SEED,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
  });
  return { res, elapsedMs, actionsSha, stateSha, detHash };
}

const meta = bitboardMetadata();
console.log("UPSTREAM_EXPORTS:", JSON.stringify(meta));

fs.mkdirSync(OUT_DIR, { recursive: true });
const rows = [];
let allVerified = true;

for (const scenario of SCENARIOS) {
  for (const agentDef of AGENTS) {
    const r1 = runOne(scenario, agentDef);
    const r2 = runOne(scenario, agentDef);
    const ok =
      r1.detHash === r2.detHash &&
      r1.actionsSha === r2.actionsSha &&
      r1.stateSha === r2.stateSha;
    if (!ok) allVerified = false;

    const solved = r1.res.outcome === "win";
    const finalScore = scoreOutcome(r1.res.outcome, r1.res.plies);
    const fname = `${GAME_ID}_${scenario.id}_${agentDef.id}.json`;

    const replay = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: scenario.id,
      rng_seed: DEFAULT_SEED,
      tick_rate_hz: 0,
      actions: r1.res.actions,
      final_score: finalScore,
      frames_or_moves: r1.res.plies,
      metric_label: "Outcome score (win=100-plies, draw=0, loss=-(100-plies))",
      higher_is_better: true,
      solved,
      determinism_hash: r1.detHash,
      agent_id: agentDef.id,
      verified_at: new Date().toISOString(),
      verified_double_run: ok,
      notes: `Upstream ${UPSTREAM_URL} (MIT, commit ${COMMIT_SHA.slice(0, 12)}). scenario=${scenario.id} (${scenario.category}), agent=${agentDef.id}, opp=${OPPONENT_ID}, outcome=${r1.res.outcome} (${r1.res.endReason}), plies=${r1.res.plies}, max_depth=${r1.res.maxDepthReached}, nodes=${r1.res.totalNodes}, tt_hits=${r1.res.totalTTHits}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_url: UPSTREAM_URL,
        license: "MIT",
        category: scenario.category,
        scenario_name: scenario.name,
        setup_moves: scenario.setupMoves,
        initial_board: r1.res.initialBoard,
        final_board: r1.res.finalBoard,
        p1_bitboard: r1.res.p1Bitboard,
        p2_bitboard: r1.res.p2Bitboard,
        agent_tier: agentDef.tier,
        search_depth: agentDef.depth,
        max_depth_reached: r1.res.maxDepthReached,
        opponent: OPPONENT_ID,
        outcome: r1.res.outcome,
        end_reason: r1.res.endReason,
        solved,
        plies: r1.res.plies,
        max_plies: scenario.maxPlies,
        stones_total: r1.res.stonesTotal,
        search_nodes: r1.res.totalNodes,
        tt_hits: r1.res.totalTTHits,
        elapsed_ms: r1.elapsedMs,
        actions_sha256: r1.actionsSha,
        state_sha256: r1.stateSha,
        replay_verified: ok,
      },
    };

    fs.writeFileSync(path.join(OUT_DIR, fname), JSON.stringify(replay, null, 2) + "\n", "utf8");
    rows.push({
      file: fname,
      scenario: scenario.id,
      cat: scenario.category,
      agent: agentDef.id,
      outcome: r1.res.outcome,
      reason: r1.res.endReason,
      plies: r1.res.plies,
      score: finalScore,
      depth: r1.res.maxDepthReached,
      nodes: r1.res.totalNodes,
      ttHits: r1.res.totalTTHits,
      ms: r1.elapsedMs,
      det: r1.detHash,
      actionsSha: r1.actionsSha,
      stateSha: r1.stateSha,
      ok,
    });
    console.log(
      `[${ok ? "OK" : "MISMATCH"}] ${scenario.id} | ${agentDef.id} | ${r1.res.outcome} (${r1.res.endReason}) | plies=${r1.res.plies} | score=${finalScore} | nodes=${r1.res.totalNodes} | ttHits=${r1.res.totalTTHits} | ${r1.elapsedMs}ms | det=${r1.detHash}`
    );
  }
}

console.log(`\nSUMMARY: ${rows.length} replays, allVerified=${allVerified}`);
if (!allVerified) process.exit(1);
