import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SCENARIOS } from "./scenarios.mjs";
import { AGENTS, DEFAULT_SEED, OPPONENT_ID, playOpeningMatch } from "./solver.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const COMMIT_SHA = "92c73750a82f740eac780f95c2f91a7d58001098";
const UPSTREAM_URL = "https://github.com/Luunynliny/ReversAi";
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
    black_discs: res.blackDiscs,
    white_discs: res.whiteDiscs,
    disc_diff: res.discDiff,
    plies: res.plies,
    final_board: res.finalBoard,
  };
  const stateSha = sha256Hex(stateObj);
  const detHash = sha256Hex({
    game_id: "ext_js_reversai",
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
let count = 0;
let allVerified = true;
const summary = { baseline: { w: 0, d: 0, l: 0, diff: 0 }, tas_solver: { w: 0, d: 0, l: 0, diff: 0 } };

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
    const fname = `ext_js_reversai_${scenario.id}_${agentDef.id}.json`;
    const replay = {
      schema_version: "1.0",
      game_id: "ext_js_reversai",
      commit_sha: COMMIT_SHA,
      level_id: scenario.id,
      rng_seed: DEFAULT_SEED,
      tick_rate_hz: 0,
      actions: r1.res.actions,
      final_score: r1.res.discDiff,
      frames_or_moves: r1.res.plies,
      metric_label: "Final Black disc differential (black - white)",
      higher_is_better: true,
      solved,
      determinism_hash: r1.detHash,
      agent_id: agentDef.id,
      verified_at: new Date().toISOString(),
      verified_double_run: ok,
      notes: `Upstream ${UPSTREAM_URL} (MIT, commit ${COMMIT_SHA.slice(0, 12)}). scenario=${scenario.id} (${scenario.name}), agent=${agentDef.id}, opp=${OPPONENT_ID}, outcome=${r1.res.outcome}, score=${r1.res.blackDiscs}-${r1.res.whiteDiscs} (diff ${r1.res.discDiff >= 0 ? "+" : ""}${r1.res.discDiff}), plies=${r1.res.plies}, nodes=${r1.res.totalNodes}.`,
      extra: {
        upstream_repo: "Luunynliny/ReversAi",
        upstream_url: UPSTREAM_URL,
        license: "MIT",
        category: scenario.category,
        scenario_name: scenario.name,
        opening_prefix: scenario.prefix,
        agent_tier: agentDef.tier,
        search_depth: agentDef.depth,
        opponent: OPPONENT_ID,
        outcome: r1.res.outcome,
        solved,
        black_discs: r1.res.blackDiscs,
        white_discs: r1.res.whiteDiscs,
        disc_diff: r1.res.discDiff,
        plies: r1.res.plies,
        total_plies: r1.res.totalPlies,
        final_board: r1.res.finalBoard,
        search_nodes: r1.res.totalNodes,
        elapsed_ms: r1.elapsedMs,
        actions_sha256: r1.actionsSha,
        state_sha256: r1.stateSha,
        replay_verified: ok,
      },
    };
    fs.writeFileSync(path.join(OUT_DIR, fname), JSON.stringify(replay, null, 2) + "\n", "utf8");
    count += 1;
    const s = summary[agentDef.id];
    if (r1.res.outcome === "win") s.w += 1;
    else if (r1.res.outcome === "draw") s.d += 1;
    else s.l += 1;
    s.diff += r1.res.discDiff;
    console.log(
      `[${ok ? "OK" : "MISMATCH"}] ${scenario.id.padEnd(14)} | ${agentDef.id.padEnd(10)} | ${r1.res.outcome.padEnd(4)} | ${String(r1.res.blackDiscs).padStart(2)}-${String(r1.res.whiteDiscs).padStart(2)} (${r1.res.discDiff >= 0 ? "+" : ""}${r1.res.discDiff}) | plies=${r1.res.plies} | nodes=${r1.res.totalNodes} | ${r1.elapsedMs}ms`
    );
  }
}

console.log(`\nSUMMARY: ${count} replays, allVerified=${allVerified}`);
console.log(`baseline:   ${summary.baseline.w}W/${summary.baseline.d}D/${summary.baseline.l}L, mean_diff=${(summary.baseline.diff / SCENARIOS.length).toFixed(2)}`);
console.log(`tas_solver: ${summary.tas_solver.w}W/${summary.tas_solver.d}D/${summary.tas_solver.l}L, mean_diff=${(summary.tas_solver.diff / SCENARIOS.length).toFixed(2)}`);
if (!allVerified) process.exit(1);
