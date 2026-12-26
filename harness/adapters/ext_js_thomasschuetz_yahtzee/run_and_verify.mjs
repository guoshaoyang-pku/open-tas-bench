import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SCENARIOS } from "./scenarios.mjs";
import { AGENTS, playGame } from "./solver.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const COMMIT_SHA = "79c0ac29940e0095431ea667de6b282846fbd5b6";
const UPSTREAM_URL = "https://github.com/ThomasSchuetz/Yahtzee";
const UPSTREAM_DIR = process.env.UPSTREAM_DIR || path.resolve(__dirname);
const OUT_DIR = process.env.OUT_DIR || path.resolve(__dirname, "../../../submissions/runs");
const SOLVE_THRESHOLD = 200;

function sha256Hex(obj) {
  const s = typeof obj === "string" ? obj : JSON.stringify(obj);
  return "sha256:" + crypto.createHash("sha256").update(s, "utf8").digest("hex");
}

function runOne(scenario, agentDef) {
  const t0 = performance.now();
  const res = playGame(UPSTREAM_DIR, scenario.seed, agentDef);
  const elapsedMs = Number((performance.now() - t0).toFixed(2));
  const actionsSha = sha256Hex(res.actions);
  const stateObj = {
    level_id: scenario.id,
    rng_seed: scenario.seed,
    scores: res.scores,
    upper_sum: res.upperSum,
    upper_bonus: res.upperBonus,
    upper_total: res.upperTotal,
    lower_total: res.lowerTotal,
    total_score: res.totalScore,
    turns: res.turns,
    decisions: res.decisions,
  };
  const stateSha = sha256Hex(stateObj);
  const detHash = sha256Hex({
    game_id: "ext_js_thomasschuetz_yahtzee",
    commit_sha: COMMIT_SHA,
    level_id: scenario.id,
    agent_id: agentDef.id,
    rng_seed: scenario.seed,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
  });
  return { res, elapsedMs, actionsSha, stateSha, detHash };
}

fs.mkdirSync(OUT_DIR, { recursive: true });
let count = 0;
let allVerified = true;
const summary = {
  baseline: { solved: 0, total: 0, sumScore: 0, bonuses: 0 },
  tas_solver: { solved: 0, total: 0, sumScore: 0, bonuses: 0 },
};

for (const scenario of SCENARIOS) {
  for (const agentDef of AGENTS) {
    const r1 = runOne(scenario, agentDef);
    const r2 = runOne(scenario, agentDef);
    const ok =
      r1.detHash === r2.detHash &&
      r1.actionsSha === r2.actionsSha &&
      r1.stateSha === r2.stateSha;
    if (!ok) allVerified = false;

    const solved = r1.res.totalScore >= SOLVE_THRESHOLD;
    const fname = `ext_js_thomasschuetz_yahtzee_${scenario.id}_${agentDef.id}.json`;
    const replay = {
      schema_version: "1.0",
      game_id: "ext_js_thomasschuetz_yahtzee",
      commit_sha: COMMIT_SHA,
      level_id: scenario.id,
      rng_seed: scenario.seed,
      tick_rate_hz: 0,
      actions: r1.res.actions,
      final_score: r1.res.totalScore,
      frames_or_moves: r1.res.decisions,
      metric_label: "Final Yahtzee total score (13 categories + upper bonus)",
      higher_is_better: true,
      solved,
      determinism_hash: r1.detHash,
      agent_id: agentDef.id,
      verified_at: new Date().toISOString(),
      verified_double_run: ok,
      notes: `Upstream ${UPSTREAM_URL} (MIT, commit ${COMMIT_SHA.slice(0, 12)}). scenario=${scenario.id} (seed=${scenario.seed}), agent=${agentDef.id}, total=${r1.res.totalScore}, upper=${r1.res.upperSum}+${r1.res.upperBonus}, lower=${r1.res.lowerTotal}, solved=${solved} (threshold>=${SOLVE_THRESHOLD}).`,
      extra: {
        upstream_repo: "ThomasSchuetz/Yahtzee",
        upstream_url: UPSTREAM_URL,
        license: "MIT",
        scenario_name: scenario.name,
        agent_tier: agentDef.tier,
        solve_threshold: SOLVE_THRESHOLD,
        solved,
        upper_sum: r1.res.upperSum,
        upper_bonus: r1.res.upperBonus,
        upper_total: r1.res.upperTotal,
        lower_total: r1.res.lowerTotal,
        total_score: r1.res.totalScore,
        scorecard: r1.res.scores,
        turns: r1.res.turns,
        decisions: r1.res.decisions,
        elapsed_ms: r1.elapsedMs,
        actions_sha256: r1.actionsSha,
        state_sha256: r1.stateSha,
        determinism_hash: r1.detHash,
        replay_verified: ok,
      },
    };
    fs.writeFileSync(path.join(OUT_DIR, fname), JSON.stringify(replay, null, 2) + "\n", "utf8");
    count += 1;
    const s = summary[agentDef.id];
    s.total += 1;
    if (solved) s.solved += 1;
    s.sumScore += r1.res.totalScore;
    if (r1.res.upperBonus > 0) s.bonuses += 1;
    console.log(
      `[${ok ? "OK" : "MISMATCH"}] ${scenario.id} | ${agentDef.id.padEnd(10)} | score=${String(r1.res.totalScore).padStart(3)} | upper=${String(r1.res.upperSum).padStart(2)}+${String(r1.res.upperBonus).padStart(2)} | lower=${String(r1.res.lowerTotal).padStart(3)} | solved=${String(solved).padEnd(5)} | ${r1.elapsedMs}ms`
    );
  }
}

console.log(`\nSUMMARY: ${count} replays, allVerified=${allVerified}`);
console.log(
  `baseline:   mean=${(summary.baseline.sumScore / summary.baseline.total).toFixed(2)}, solved=${summary.baseline.solved}/${summary.baseline.total}, bonuses=${summary.baseline.bonuses}/${summary.baseline.total}`
);
console.log(
  `tas_solver: mean=${(summary.tas_solver.sumScore / summary.tas_solver.total).toFixed(2)}, solved=${summary.tas_solver.solved}/${summary.tas_solver.total}, bonuses=${summary.tas_solver.bonuses}/${summary.tas_solver.total}`
);
if (!allVerified) process.exit(1);
