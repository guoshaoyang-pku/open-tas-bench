import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import {
  GAME_ID,
  UPSTREAM_REPO,
  COMMIT_SHA,
  UPSTREAM_COMMIT_SHORT,
  TICK_RATE_HZ,
  MAX_TICKS,
  replayActions
} from "./adapter.mjs";
import { runBaseline, runTas } from "./solver.mjs";

const REPO_ROOT = "/tmp/open-tas-bench";
const ADAPTER_DIR = path.join(REPO_ROOT, "harness", "adapters", GAME_ID);
const RUNS_DIR = path.join(REPO_ROOT, "submissions", "runs");
fs.mkdirSync(RUNS_DIR, { recursive: true });

const SEEDS = [42, 99];
const LEVEL_ID = "boss_rush_3stage_all_clear";
const NOW = new Date().toISOString();

function verifyAndBuildRecord(name, agentId, agentTier, seed, runFn) {
  const t0 = performance.now();
  const res1 = runFn(seed);
  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(3));

  // Fresh double-run verification purely from recorded actions
  const res2 = replayActions(seed, res1.actions, MAX_TICKS);

  assert.equal(
    res2.actions_sha256,
    res1.actions_sha256,
    `${name}: actions_sha256 mismatch on double-run`
  );
  assert.equal(
    res2.determinism_hash,
    res1.determinism_hash,
    `${name}: determinism_hash mismatch on double-run`
  );
  assert.equal(res2.metrics.final_score, res1.metrics.final_score, `${name}: score mismatch`);
  assert.equal(res2.metrics.frames_or_moves, res1.metrics.frames_or_moves, `${name}: ticks mismatch`);
  assert.equal(res2.metrics.hp_end, res1.metrics.hp_end, `${name}: hp mismatch`);
  assert.equal(res2.metrics.hits_taken, res1.metrics.hits_taken, `${name}: hits mismatch`);
  assert.equal(
    res2.metrics.bosses_defeated_count,
    res1.metrics.bosses_defeated_count,
    `${name}: bosses mismatch`
  );

  const replayRel = `submissions/runs/${name}.json`;
  const replayPath = path.join(REPO_ROOT, replayRel);

  const replayDoc = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: res1.actions,
    final_score: res1.metrics.final_score,
    frames_or_moves: res1.metrics.frames_or_moves,
    metric_label: "ticks_to_all_boss_clear (lower is faster, 0 hits)",
    higher_is_better: false,
    determinism_hash: res1.determinism_hash,
    agent_id: agentId,
    verified_at: NOW,
    verified_double_run: true,
    notes: `MIT hayato-kishikawa/3d-shooting-game (${UPSTREAM_COMMIT_SHORT}); Mulberry32 PRNG replacing the 3 Math.random() calls in src/core/Enemy.ts; unmodified src/core physics bundled via esbuild.`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_license: "MIT",
      agent_tier: agentTier,
      actions_sha256: res1.actions_sha256,
      verified_double_run: true,
      elapsed_sec: elapsedSec,
      metrics: res1.metrics
    }
  };

  fs.writeFileSync(replayPath, JSON.stringify(replayDoc, null, 2) + "\n", "utf8");

  return {
    name,
    agent_id: agentId,
    agent_tier: agentTier,
    rng_seed: seed,
    replay_file: replayRel,
    solved: res1.metrics.cleared,
    cleared: res1.metrics.cleared,
    end_reason: res1.metrics.end_reason,
    stage_reached: res1.metrics.stage_reached,
    bosses_defeated: res1.metrics.bosses_defeated,
    bosses_defeated_count: res1.metrics.bosses_defeated_count,
    final_score: res1.metrics.final_score,
    enemies_killed: res1.metrics.enemies_killed,
    shots_fired: res1.metrics.shots_fired,
    shots_hit_total: res1.metrics.shots_hit_total,
    accuracy_pct: res1.metrics.accuracy_pct,
    hits_taken: res1.metrics.hits_taken,
    enemy_collisions: res1.metrics.enemy_collisions,
    boss_bullet_hits: res1.metrics.boss_bullet_hits,
    deaths: res1.metrics.deaths,
    hp_end: res1.metrics.hp_end,
    boss_cores_earned: res1.metrics.boss_cores_earned,
    upgrades_purchased: res1.metrics.upgrades_purchased,
    frames_or_moves: res1.metrics.frames_or_moves,
    duration_sec: Number((res1.metrics.frames_or_moves / TICK_RATE_HZ).toFixed(2)),
    actions_sha256: res1.actions_sha256,
    determinism_hash: res1.determinism_hash,
    verified_double_run: true,
    elapsed_sec: elapsedSec
  };
}

const runs = [];
for (const seed of SEEDS) {
  runs.push(
    verifyAndBuildRecord(
      `${GAME_ID}_baseline_seed${seed}`,
      "scripted_sweep_baseline",
      "baseline",
      seed,
      (s) => runBaseline(s, MAX_TICKS)
    )
  );
  runs.push(
    verifyAndBuildRecord(
      `${GAME_ID}_beam_lookahead_tas_seed${seed}`,
      "beam_lookahead_tas",
      "tas",
      seed,
      (s) => runTas(s, { useUpgrades: true, maxTicks: MAX_TICKS })
    )
  );
}

const b42 = runs.find((r) => r.name === `${GAME_ID}_baseline_seed42`);
const b99 = runs.find((r) => r.name === `${GAME_ID}_baseline_seed99`);
const t42 = runs.find((r) => r.name === `${GAME_ID}_beam_lookahead_tas_seed42`);
const t99 = runs.find((r) => r.name === `${GAME_ID}_beam_lookahead_tas_seed99`);
const seedDivergenceVerified = b42.determinism_hash !== b99.determinism_hash && t42.determinism_hash !== t99.determinism_hash;

const deltas = SEEDS.map((seed) => {
  const b = runs.find((r) => r.agent_tier === "baseline" && r.rng_seed === seed);
  const t = runs.find((r) => r.agent_tier === "tas" && r.rng_seed === seed);
  return {
    rng_seed: seed,
    ticks_delta: t.frames_or_moves - b.frames_or_moves,
    ticks_pct: Number((((t.frames_or_moves - b.frames_or_moves) / b.frames_or_moves) * 100).toFixed(2)),
    hits_delta: t.hits_taken - b.hits_taken,
    hp_delta: t.hp_end - b.hp_end,
    accuracy_delta_pp: Number((t.accuracy_pct - b.accuracy_pct).toFixed(2)),
    score_delta: t.final_score - b.final_score
  };
});

const summary = {
  adapter_id: GAME_ID,
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  upstream_license: "MIT",
  level_id: LEVEL_ID,
  tick_rate_hz: TICK_RATE_HZ,
  max_ticks_budget: MAX_TICKS,
  seed_divergence_verified: seedDivergenceVerified,
  generated_at: NOW,
  deltas_vs_baseline: deltas,
  runs
};

const summaryPath = path.join(ADAPTER_DIR, "summary.json");
fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
console.log(JSON.stringify(summary, null, 2));
