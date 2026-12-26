import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SCENARIOS } from "./scenarios.mjs";
import { MILLS, NUM_NODES } from "./shim.mjs";
import { AGENTS, DEFAULT_SEED, OPPONENT_ID, playOpeningMatch } from "./solver.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const COMMIT_SHA = "ac5cbb59e01f1931cabaad608c6c310e32a2fba8";
const UPSTREAM_URL = "https://github.com/jcgoodwin86/nine-man-morris";
const OUT_DIR = process.env.OUT_DIR || path.resolve(__dirname, "../../../submissions/runs");

function sha256Hex(obj) {
  const s = typeof obj === "string" ? obj : JSON.stringify(obj);
  return "sha256:" + crypto.createHash("sha256").update(s, "utf8").digest("hex");
}

function runOne(scenario, agentDef) {
  const t0 = performance.now();
  const res = playOpeningMatch(scenario.prefix, agentDef);
  const elapsedMs = Number((performance.now() - t0).toFixed(2));
  const actionsSha = sha256Hex(res.actions);
  const stateObj = {
    level_id: scenario.id,
    prefix: scenario.prefix,
    outcome: res.outcome,
    white_pieces: res.whitePieces,
    black_pieces: res.blackPieces,
    piece_diff: res.pieceDiff,
    plies: res.plies,
    final_board: res.finalBoard,
  };
  const stateSha = sha256Hex(stateObj);
  const detHash = sha256Hex({
    game_id: "ext_js_jcgoodwin_morris",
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

fs.mkdirSync(OUT_DIR, { recursive: true });
console.log(`Upstream board verified: ${NUM_NODES} nodes, ${MILLS.length} mills`);

const summary = [];
for (const scenario of SCENARIOS) {
  for (const agentDef of AGENTS) {
    const r1 = runOne(scenario, agentDef);
    const r2 = runOne(scenario, agentDef);
    const matched =
      r1.actionsSha === r2.actionsSha &&
      r1.stateSha === r2.stateSha &&
      r1.detHash === r2.detHash;
    if (!matched) {
      throw new Error(`Double-run mismatch for ${scenario.id} / ${agentDef.id}`);
    }
    const res = r1.res;
    const record = {
      schema_version: "1.0",
      game_id: "ext_js_jcgoodwin_morris",
      commit_sha: COMMIT_SHA,
      level_id: scenario.id,
      rng_seed: DEFAULT_SEED,
      tick_rate_hz: 0,
      actions: res.actions,
      final_score: res.pieceDiff,
      frames_or_moves: res.plies,
      metric_label: "Final White piece differential (white - black)",
      higher_is_better: true,
      solved: res.solved,
      determinism_hash: r1.detHash,
      agent_id: agentDef.id,
      verified_at: new Date().toISOString(),
      verified_double_run: true,
      notes: `Upstream ${UPSTREAM_URL} (MIT, commit ac5cbb59e01f). scenario=${scenario.id} (${scenario.name}), agent=${agentDef.id}, opp=${OPPONENT_ID}, outcome=${res.outcome}, score=${res.whitePieces}-${res.blackPieces} (diff ${res.pieceDiff >= 0 ? "+" : ""}${res.pieceDiff}), plies=${res.plies}, nodes=${res.searchNodes}.`,
      extra: {
        upstream_repo: "jcgoodwin86/nine-man-morris",
        upstream_url: UPSTREAM_URL,
        license: "MIT",
        category: "opening",
        scenario_name: scenario.name,
        opening_prefix: scenario.prefix,
        agent_tier: agentDef.tier,
        search_depth: agentDef.searchDepth,
        opponent: OPPONENT_ID,
        outcome: res.outcome,
        solved: res.solved,
        white_pieces: res.whitePieces,
        black_pieces: res.blackPieces,
        piece_diff: res.pieceDiff,
        plies: res.plies,
        final_board: res.finalBoard,
        search_nodes: res.searchNodes,
        elapsed_ms: r1.elapsedMs,
        actions_sha256: r1.actionsSha,
        state_sha256: r1.stateSha,
        replay_verified: true,
      },
    };
    const outPath = path.join(OUT_DIR, `ext_js_jcgoodwin_morris_${scenario.id}_${agentDef.id}.json`);
    fs.writeFileSync(outPath, JSON.stringify(record, null, 2) + "\n", "utf8");
    summary.push({
      scenario: scenario.id,
      agent: agentDef.id,
      outcome: res.outcome,
      score: `${res.whitePieces}-${res.blackPieces}`,
      diff: res.pieceDiff,
      plies: res.plies,
      nodes: res.searchNodes,
      ms: r1.elapsedMs,
      det: r1.detHash.slice(7, 19),
    });
  }
}

console.table(summary);
console.log(`Wrote ${summary.length} double-run verified replay JSONs to ${OUT_DIR}`);
