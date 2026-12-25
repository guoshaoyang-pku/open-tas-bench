// Generates, double-run verifies, and writes open-tas-bench replay submissions for ext_js_grimsheet.
import fs from "node:fs";
import path from "node:path";
import { COMMIT_SHA, FULL_COMMIT_SHA, GAME_ID, LEVEL_ID, replayCampaign } from "./adapter.mjs";
import { solveBaselineGreedy, solveTasBeam } from "./solver.mjs";

const OUT_DIR = "/tmp/grimsheet-build/out";
fs.mkdirSync(OUT_DIR, { recursive: true });

const SEEDS = [42, 99];
const BEAM_WIDTH = 120;
const MAX_TURNS = 30;
const METRIC_LABEL = "Campaign Score = clears*1000 + hp_remaining*50 + ink_remaining*30 - turns*5 - damage*20 (higher is better; 6 levels)";

function verifyAndBuildSubmission({ agentId, agentTier, rngSeed, actions, elapsedSec, solverParams, searchMeta }) {
  const run1 = replayCampaign(actions, rngSeed);
  const run2 = replayCampaign(actions, rngSeed);

  if (
    run1.determinism_hash !== run2.determinism_hash ||
    run1.actions_sha256 !== run2.actions_sha256 ||
    run1.final_score !== run2.final_score ||
    run1.total_turns !== run2.total_turns ||
    run1.total_damage !== run2.total_damage ||
    run1.clears !== run2.clears
  ) {
    throw new Error(`DOUBLE-RUN MISMATCH for ${agentId} seed=${rngSeed}!`);
  }

  const filename = `${GAME_ID}_${LEVEL_ID}_${agentId}_seed${rngSeed}.json`;
  const verifiedAt = new Date().toISOString();
  const submission = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: rngSeed,
    tick_rate_hz: 1,
    actions,
    final_score: run1.final_score,
    frames_or_moves: run1.total_turns,
    metric_label: METRIC_LABEL,
    higher_is_better: true,
    determinism_hash: run1.determinism_hash,
    agent_id: agentId,
    verified_at: verifiedAt,
    verified_double_run: true,
    notes: `clears=${run1.clears}/6, score=${run1.final_score}, turns=${run1.total_turns}, damage=${run1.total_damage}, hp_rem=${run1.total_hp_remaining}, ink_rem=${run1.total_ink_remaining}, edits=${run1.total_edits}, refused=${run1.refused_count}`,
    extra: {
      agent_tier: agentTier,
      upstream_repo: "https://github.com/UBayouski/Grimsheet",
      full_commit_sha: FULL_COMMIT_SHA,
      solved: run1.solved,
      clears: run1.clears,
      total_levels: 6,
      total_turns: run1.total_turns,
      total_damage: run1.total_damage,
      total_hp_remaining: run1.total_hp_remaining,
      total_ink_remaining: run1.total_ink_remaining,
      total_edits: run1.total_edits,
      refused_count: run1.refused_count,
      actions_sha256: run1.actions_sha256,
      solve_elapsed_sec: Number(elapsedSec.toFixed(4)),
      solver_params: solverParams,
      search_meta: searchMeta ?? null,
      per_level: run1.per_level,
    },
  };

  fs.writeFileSync(path.join(OUT_DIR, filename), JSON.stringify(submission, null, 2) + "\n", "utf8");
  return { filename, submission, run1 };
}

const summaryRows = [];
for (const rngSeed of SEEDS) {
  const t0 = performance.now();
  const baseActions = solveBaselineGreedy(rngSeed);
  const baseElapsed = (performance.now() - t0) / 1000;
  const baseRes = verifyAndBuildSubmission({
    agentId: "baseline_greedy",
    agentTier: "baseline",
    rngSeed,
    actions: baseActions,
    elapsedSec: baseElapsed,
    solverParams: { maxTurns: 30, editsEnabled: false },
  });

  const t1 = performance.now();
  const tasOut = solveTasBeam(rngSeed, { beamWidth: BEAM_WIDTH, maxTurns: MAX_TURNS });
  const tasElapsed = (performance.now() - t1) / 1000;
  const tasRes = verifyAndBuildSubmission({
    agentId: "tas_beam",
    agentTier: "tas",
    rngSeed,
    actions: tasOut.actions,
    elapsedSec: tasElapsed,
    solverParams: { beamWidth: BEAM_WIDTH, maxTurns: MAX_TURNS, editsEnabled: true },
    searchMeta: tasOut.meta,
  });

  summaryRows.push({
    rng_seed: rngSeed,
    baseline: {
      file: baseRes.filename,
      clears: baseRes.run1.clears,
      score: baseRes.run1.final_score,
      turns: baseRes.run1.total_turns,
      damage: baseRes.run1.total_damage,
      hp_rem: baseRes.run1.total_hp_remaining,
      ink_rem: baseRes.run1.total_ink_remaining,
      edits: baseRes.run1.total_edits,
      elapsed_sec: Number(baseElapsed.toFixed(4)),
      determinism_hash: baseRes.run1.determinism_hash,
      actions_sha256: baseRes.run1.actions_sha256,
    },
    tas: {
      file: tasRes.filename,
      clears: tasRes.run1.clears,
      score: tasRes.run1.final_score,
      turns: tasRes.run1.total_turns,
      damage: tasRes.run1.total_damage,
      hp_rem: tasRes.run1.total_hp_remaining,
      ink_rem: tasRes.run1.total_ink_remaining,
      edits: tasRes.run1.total_edits,
      elapsed_sec: Number(tasElapsed.toFixed(4)),
      determinism_hash: tasRes.run1.determinism_hash,
      actions_sha256: tasRes.run1.actions_sha256,
      per_level: tasRes.run1.per_level.map((l) => ({
        level_id: l.level_id,
        status: l.status,
        turns: l.turns,
        damage: l.damage_taken,
        hp_rem: l.hp_remaining,
        ink_rem: l.ink_remaining,
        edits: l.edits_used,
      })),
    },
    delta_vs_baseline: {
      clears: tasRes.run1.clears - baseRes.run1.clears,
      score: tasRes.run1.final_score - baseRes.run1.final_score,
      turns: tasRes.run1.total_turns - baseRes.run1.total_turns,
      damage: tasRes.run1.total_damage - baseRes.run1.total_damage,
    },
  });
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: "https://github.com/UBayouski/Grimsheet",
  commit_sha: COMMIT_SHA,
  full_commit_sha: FULL_COMMIT_SHA,
  level_id: LEVEL_ID,
  metric_label: METRIC_LABEL,
  verified_double_run: true,
  results: summaryRows,
};

fs.writeFileSync(path.join(OUT_DIR, "summary.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");
console.log(JSON.stringify(summary, null, 2));
