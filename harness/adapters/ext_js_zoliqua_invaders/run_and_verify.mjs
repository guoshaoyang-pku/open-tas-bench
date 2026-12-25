import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  UPSTREAM_REPO,
  COMMIT_SHA,
  LICENSE,
  TICK_RATE_HZ,
  TARGET_WAVES,
  LEVEL_ID,
  replayActions,
} from "./adapter.mjs";
import { solveAgent } from "./solver.mjs";

const OUT_DIR = process.env.RUNS_DIR || "/tmp/open-tas-bench/submissions/runs";
const ADAPTER_DIR = path.dirname(new URL(import.meta.url).pathname);
fs.mkdirSync(OUT_DIR, { recursive: true });

const configs = [
  { agent_id: "baseline_noop", seed: 42, tier: "baseline", filename: `${GAME_ID}_baseline_noop_seed42.json` },
  { agent_id: "builtin_autopilot", seed: 42, tier: "scripted", filename: `${GAME_ID}_builtin_autopilot_seed42.json` },
  { agent_id: "builtin_autopilot", seed: 99, tier: "scripted", filename: `${GAME_ID}_builtin_autopilot_seed99.json` },
  { agent_id: "tas_zero_death_fast", seed: 42, tier: "tas", filename: `${GAME_ID}_tas_zero_death_fast_seed42.json` },
  { agent_id: "tas_zero_death_fast", seed: 99, tier: "tas", filename: `${GAME_ID}_tas_zero_death_fast_seed99.json` },
];

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  upstream_license: LICENSE,
  level_id: LEVEL_ID,
  tick_rate_hz: TICK_RATE_HZ,
  target_waves: TARGET_WAVES,
  generated_at: new Date().toISOString(),
  runs: [],
};

for (const cfg of configs) {
  const { actions, elapsedSec } = solveAgent(cfg.agent_id, cfg.seed, TARGET_WAVES);

  // Double-run determinism verification via step(state, TICK_MS, input)
  const run1 = replayActions(cfg.seed, actions, TARGET_WAVES);
  const run2 = replayActions(cfg.seed, actions, TARGET_WAVES);
  if (run1.determinism_hash !== run2.determinism_hash) {
    throw new Error(`Determinism mismatch for ${cfg.filename}: ${run1.determinism_hash} vs ${run2.determinism_hash}`);
  }

  const replay = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: cfg.seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: run1.score,
    frames_or_moves: run1.tick,
    metric_label: "Score (higher is better; target 3 waves cleared, 0 deaths)",
    higher_is_better: true,
    determinism_hash: run1.determinism_hash,
    agent_id: cfg.agent_id,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `waves_cleared=${run1.waves_cleared}/${TARGET_WAVES}, deaths=${run1.deaths}, shots=${run1.shots_fired}, kills=${run1.aliens_killed}, ufo_hits=${run1.ufo_hits}, end_reason=${run1.end_reason}`,
    extra: {
      agent_tier: cfg.tier,
      solved: run1.solved,
      end_reason: run1.end_reason,
      waves_cleared: run1.waves_cleared,
      wave_reached: run1.wave,
      wave_clear_ticks: run1.wave_clear_ticks,
      deaths: run1.deaths,
      lives_remaining: run1.lives,
      shots_fired: run1.shots_fired,
      aliens_killed: run1.aliens_killed,
      ufo_hits: run1.ufo_hits,
      actions_sha256: run1.actions_sha256,
      solve_elapsed_sec: Number(elapsedSec.toFixed(3)),
    },
  };

  const outPath = path.join(OUT_DIR, cfg.filename);
  fs.writeFileSync(outPath, JSON.stringify(replay) + "\n");

  const row = {
    agent_id: cfg.agent_id,
    agent_tier: cfg.tier,
    rng_seed: cfg.seed,
    replay_file: `submissions/runs/${cfg.filename}`,
    solved: run1.solved,
    end_reason: run1.end_reason,
    score: run1.score,
    waves_cleared: run1.waves_cleared,
    deaths: run1.deaths,
    ticks: run1.tick,
    shots_fired: run1.shots_fired,
    aliens_killed: run1.aliens_killed,
    ufo_hits: run1.ufo_hits,
    wave_clear_ticks: run1.wave_clear_ticks,
    determinism_hash: run1.determinism_hash,
    actions_sha256: run1.actions_sha256,
    verified_double_run: true,
    solve_elapsed_sec: Number(elapsedSec.toFixed(3)),
  };
  summary.runs.push(row);
  console.log(
    `[${cfg.agent_id} seed=${cfg.seed}] solved=${row.solved} score=${row.score} waves=${row.waves_cleared} deaths=${row.deaths} ticks=${row.ticks} ufo=${row.ufo_hits} end=${row.end_reason} hash=${row.determinism_hash.slice(0, 19)}... (${row.solve_elapsed_sec}s)`
  );
}

// Verify seed divergence for TAS solver
const tas42 = summary.runs.find((r) => r.agent_id === "tas_zero_death_fast" && r.rng_seed === 42);
const tas99 = summary.runs.find((r) => r.agent_id === "tas_zero_death_fast" && r.rng_seed === 99);
summary.seed_divergence_verified = Boolean(tas42 && tas99 && tas42.determinism_hash !== tas99.determinism_hash);

fs.writeFileSync(path.join(ADAPTER_DIR, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log("WROTE summary.json | seed_divergence_verified =", summary.seed_divergence_verified);
