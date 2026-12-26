import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { playMatch } from "./engine.mjs";
import { SCENARIOS } from "./scenarios.mjs";
import { AGENTS, DEFAULT_SEED, OPPONENT_ID, makeOpponent } from "./solver.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const COMMIT_SHA = "273ebe7505119aedbc4815cb64a53c6b31b5af1a";
const UPSTREAM_URL = "https://github.com/lhttjdr/xiangqi";
const OUT_DIR = process.env.OUT_DIR || path.resolve(__dirname, "../../../submissions/runs");

function sha256Hex(obj) {
  const s = typeof obj === "string" ? obj : JSON.stringify(obj);
  return "sha256:" + crypto.createHash("sha256").update(s, "utf8").digest("hex");
}

function scoreOutcome(outcome, plies) {
  if (outcome === "win") return 200 - plies;
  if (outcome === "loss") return -(200 - plies);
  return 0;
}

function runOne(scenario, agentDef) {
  const t0 = performance.now();
  const res = playMatch(scenario.fen, agentDef.create(DEFAULT_SEED), makeOpponent(), scenario.maxPlies);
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
    game_id: "ext_js_xiangqi",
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
    const fname = `ext_js_xiangqi_${scenario.id}_${agentDef.id}.json`;
    const replay = {
      schema_version: "1.0",
      game_id: "ext_js_xiangqi",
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
      notes: `Upstream ${UPSTREAM_URL} (MIT, commit ${COMMIT_SHA.slice(0, 10)}). scenario=${scenario.id} (${scenario.category}), agent=${agentDef.id}, opp=${OPPONENT_ID}, outcome=${r1.res.outcome} (${r1.res.endReason}), plies=${r1.res.plies}, mat_diff=${r1.res.finalMaterialDiff}, nodes=${r1.res.totalNodes}, tt_hits=${r1.res.totalTTHits}.`,
      extra: {
        upstream_repo: "lhttjdr/xiangqi",
        upstream_url: UPSTREAM_URL,
        license: "MIT",
        category: scenario.category,
        scenario_name: scenario.name,
        initial_fen: scenario.fen,
        agent_tier: agentDef.tier,
        search_depth: agentDef.depth,
        opponent: OPPONENT_ID,
        outcome: r1.res.outcome,
        end_reason: r1.res.endReason,
        solved,
        plies: r1.res.plies,
        max_plies: scenario.maxPlies,
        final_fen: r1.res.finalFen,
        final_material_diff: r1.res.finalMaterialDiff,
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
      mat: r1.res.finalMaterialDiff,
      nodes: r1.res.totalNodes,
      ttHits: r1.res.totalTTHits,
      ms: r1.elapsedMs,
      det: r1.detHash,
      actionsSha: r1.actionsSha,
      stateSha: r1.stateSha,
      ok,
    });
    console.log(
      `[${ok ? "OK" : "MISMATCH"}] ${scenario.id} | ${agentDef.id} | ${r1.res.outcome} (${r1.res.endReason}) | plies=${r1.res.plies} | score=${finalScore} | mat=${r1.res.finalMaterialDiff} | nodes=${r1.res.totalNodes} | ttHits=${r1.res.totalTTHits} | ${r1.elapsedMs}ms`
    );
  }
}

console.log(`\nSUMMARY: ${rows.length} replays, allVerified=${allVerified}`);
if (!allVerified) process.exit(1);
