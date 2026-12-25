// Runs baseline & TAS solvers across 3 scenarios x 2 seeds,
// verifies double-run SHA-256 determinism, writes replay JSONs & summary.json.

import fs from "node:fs";
import path from "node:path";
import { SCENARIOS, replayActions } from "./adapter.mjs";
import { solveBaseline, solveTas } from "./solver.mjs";

const COMMIT_SHA = "7224e2b825f9";
const GAME_ID = "ext_js_harmless";
const SEEDS = [42, 99];
const OUT_DIR = "/tmp/open-tas-ext-batch34/ext_js_harmless/runs";
fs.mkdirSync(OUT_DIR, { recursive: true });

function buildReplay(scenarioId, seed, agentId, agentTier, solveResult) {
  const { actions, solve_elapsed_sec, params } = solveResult;
  // Independent double-run replay verification from fresh seedWorld(seed)
  const r1 = replayActions(scenarioId, seed, actions);
  const r2 = replayActions(scenarioId, seed, actions);
  const verified =
    r1.determinism_hash === r2.determinism_hash &&
    r1.actions_sha256 === r2.actions_sha256 &&
    r1.digest.final_score === r2.digest.final_score &&
    r1.digest.tick === r2.digest.tick;

  if (!verified) {
    throw new Error(`Determinism mismatch for ${scenarioId} seed=${seed} agent=${agentId}`);
  }

  const d = r1.digest;
  const levelId = scenarioId;
  const noteParts = [
    `solved=${d.solved}`,
    `kills=${d.kills}/${d.total_enemies}`,
    `tick=${d.tick}`,
    `shots=${d.shots_fired}`,
    `acc=${(d.accuracy * 100).toFixed(1)}%`,
    `dmg_taken=${d.damage_taken}`,
    `ecm=${d.ecm_fired}`,
    `warheads=${d.warheads_taken}`,
    `end_reason=${d.end_reason}`,
  ];

  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: seed,
    tick_rate_hz: 60,
    actions,
    final_score: d.final_score,
    frames_or_moves: d.tick,
    metric_label: "Score (higher is better; clear all targets fast, max shields/accuracy, 0 deaths)",
    higher_is_better: true,
    determinism_hash: r1.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: noteParts.join(", "),
    extra: {
      agent_tier: agentTier,
      scenario_label: SCENARIOS[scenarioId].label,
      solved: d.solved,
      end_reason: d.end_reason,
      kills: d.kills,
      total_enemies: d.total_enemies,
      player_alive: d.player_alive,
      pools_left: d.pools_left,
      shots_fired: d.shots_fired,
      hits: d.hits,
      misses: d.misses,
      accuracy: d.accuracy,
      damage_dealt: d.damage_dealt,
      damage_taken: d.damage_taken,
      warheads_taken: d.warheads_taken,
      ecm_fired: d.ecm_fired,
      enemy_states: d.enemy_states,
      solver_params: params,
      actions_sha256: r1.actions_sha256,
      solve_elapsed_sec,
    },
  };
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: "atomic14/harmless",
  commit_sha: COMMIT_SHA,
  verified_at: new Date().toISOString(),
  runs: [],
};

for (const scenarioId of Object.keys(SCENARIOS)) {
  for (const seed of SEEDS) {
    // Baseline
    const bRes = solveBaseline(scenarioId, seed);
    const bRep = buildReplay(scenarioId, seed, "baseline_scripted_autopilot", "baseline", bRes);
    const bFile = `${GAME_ID}_${scenarioId}_baseline_seed${seed}.json`;
    fs.writeFileSync(path.join(OUT_DIR, bFile), JSON.stringify(bRep));

    // TAS
    const tRes = solveTas(scenarioId, seed);
    const tRep = buildReplay(scenarioId, seed, "tas_dogfight_opt", "tas", tRes);
    const tFile = `${GAME_ID}_${scenarioId}_tas_seed${seed}.json`;
    fs.writeFileSync(path.join(OUT_DIR, tFile), JSON.stringify(tRep));

    const scoreDelta = tRep.final_score - bRep.final_score;
    const tickDelta = tRep.frames_or_moves - bRep.frames_or_moves;

    console.log(
      `[${scenarioId} s${seed}] ` +
      `BASE: score=${bRep.final_score} solved=${bRep.extra.solved} kills=${bRep.extra.kills}/${bRep.extra.total_enemies} tick=${bRep.frames_or_moves} dmg_in=${bRep.extra.damage_taken} ecm=${bRep.extra.ecm_fired} | ` +
      `TAS(${tRes.params.name}): score=${tRep.final_score} solved=${tRep.extra.solved} kills=${tRep.extra.kills}/${tRep.extra.total_enemies} tick=${tRep.frames_or_moves} dmg_in=${tRep.extra.damage_taken} ecm=${tRep.extra.ecm_fired} | ` +
      `DELTA: score=${scoreDelta >= 0 ? "+" : ""}${scoreDelta} ticks=${tickDelta >= 0 ? "+" : ""}${tickDelta}`
    );

    summary.runs.push(
      { file: bFile, scenario: scenarioId, seed, agent: "baseline", solved: bRep.extra.solved, score: bRep.final_score, ticks: bRep.frames_or_moves, kills: bRep.extra.kills, total: bRep.extra.total_enemies, accuracy: bRep.extra.accuracy, dmg_taken: bRep.extra.damage_taken, ecm: bRep.extra.ecm_fired, warheads: bRep.extra.warheads_taken, det_hash: bRep.determinism_hash, actions_sha256: bRep.extra.actions_sha256, verified: bRep.verified_double_run },
      { file: tFile, scenario: scenarioId, seed, agent: "tas", param_profile: tRes.params.name, solved: tRep.extra.solved, score: tRep.final_score, ticks: tRep.frames_or_moves, kills: tRep.extra.kills, total: tRep.extra.total_enemies, accuracy: tRep.extra.accuracy, dmg_taken: tRep.extra.damage_taken, ecm: tRep.extra.ecm_fired, warheads: tRep.extra.warheads_taken, det_hash: tRep.determinism_hash, actions_sha256: tRep.extra.actions_sha256, verified: tRep.verified_double_run }
    );
  }
}

fs.writeFileSync("/tmp/open-tas-ext-batch34/ext_js_harmless/summary.json", JSON.stringify(summary, null, 2));
console.log("ALL DONE. Verified 12 runs (double-run SHA-256).");
