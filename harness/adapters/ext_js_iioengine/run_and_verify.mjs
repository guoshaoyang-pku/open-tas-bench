import fs from "node:fs";
import path from "node:path";
import {
  ADAPTER_ID,
  UPSTREAM_REPO,
  COMMIT_SHA,
  LICENSE,
  TICK_HZ,
  replayPlatformer,
  replayRacer,
  replayScrollShooter,
} from "./adapter.mjs";
import { solvePlatformer } from "./solvers/platformer.mjs";
import { solveRacer } from "./solvers/racer.mjs";
import { solveScrollShooter } from "./solvers/scrollshooter.mjs";

const OUT_DIR = process.env.RUNS_DIR || "/tmp/open-tas-ext-batch36/runs_iioengine";
const ADAPTER_DIR = path.dirname(new URL(import.meta.url).pathname);
fs.mkdirSync(OUT_DIR, { recursive: true });

const configs = [
  // platformer (2 seeds)
  { game: "platformer", agent_id: "baseline_noop", tier: "baseline", seed: 42 },
  { game: "platformer", agent_id: "builtin_autopilot", tier: "scripted", seed: 42 },
  { game: "platformer", agent_id: "builtin_autopilot", tier: "scripted", seed: 99 },
  { game: "platformer", agent_id: "tas_speed_coins", tier: "tas", seed: 42 },
  { game: "platformer", agent_id: "tas_speed_coins", tier: "tas", seed: 99 },
  // racer (2 seeds)
  { game: "racer", agent_id: "baseline_noop", tier: "baseline", seed: 42 },
  { game: "racer", agent_id: "builtin_autopilot", tier: "scripted", seed: 42 },
  { game: "racer", agent_id: "builtin_autopilot", tier: "scripted", seed: 99 },
  { game: "racer", agent_id: "tas_optimal_line", tier: "tas", seed: 42 },
  { game: "racer", agent_id: "tas_optimal_line", tier: "tas", seed: 99 },
  // scrollshooter (2 seeds)
  { game: "scrollshooter", agent_id: "baseline_noop", tier: "baseline", seed: 42 },
  { game: "scrollshooter", agent_id: "builtin_autopilot", tier: "scripted", seed: 42 },
  { game: "scrollshooter", agent_id: "builtin_autopilot", tier: "scripted", seed: 99 },
  { game: "scrollshooter", agent_id: "tas_intercept", tier: "tas", seed: 42 },
  { game: "scrollshooter", agent_id: "tas_intercept", tier: "tas", seed: 99 },
];

const summary = {
  adapter_id: ADAPTER_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  upstream_license: LICENSE,
  excluded_games: ["snake"],
  selected_games: ["platformer", "racer", "scrollshooter"],
  generated_at: new Date().toISOString(),
  runs: [],
};

for (const cfg of configs) {
  let actions, elapsedSec, run1, run2, levelId, metricLabel, notes;
  if (cfg.game === "platformer") {
    ({ actions, elapsedSec } = solvePlatformer(cfg.agent_id, cfg.seed));
    run1 = replayPlatformer(cfg.seed, actions);
    run2 = replayPlatformer(cfg.seed, actions);
    levelId = "platformer_flag_coins_fast";
    metricLabel = "Coins*1000 + speed bonus (higher is better; upstream has no gameplay RNG)";
    notes = `platformer solved=${run1.solved}, coins=${run1.coins}/${run1.total_coins}, falls=${run1.deaths}, ticks=${run1.ticks}, final_x=${run1.final_x}, rng_used=false, end_reason=${run1.end_reason}`;
  } else if (cfg.game === "racer") {
    ({ actions, elapsedSec } = solveRacer(cfg.agent_id, cfg.seed));
    run1 = replayRacer(cfg.seed, actions);
    run2 = replayRacer(cfg.seed, actions);
    levelId = "racer_3laps_traffic";
    metricLabel = "Time-remaining score (higher is better; 3 laps with 6 traffic cars; upstream has no gameplay RNG)";
    notes = `racer solved=${run1.solved}, lap=${run1.lap}/3, race_time_sec=${run1.race_time_sec}, best_lap_sec=${run1.best_lap_sec}, off_road_ticks=${run1.off_road_ticks}, collisions=${run1.collisions}, ticks=${run1.ticks}, rng_used=false, end_reason=${run1.end_reason}`;
  } else {
    ({ actions, elapsedSec } = solveScrollShooter(cfg.agent_id, cfg.seed));
    run1 = replayScrollShooter(cfg.seed, actions);
    run2 = replayScrollShooter(cfg.seed, actions);
    levelId = "scrollshooter_60s_score";
    metricLabel = "Score in 60s (higher is better; big meteor=50 + splits into 5 small, small=10)";
    notes = `scrollshooter score=${run1.score}, wave=${run1.wave}, shots=${run1.shots_fired}, hits=${run1.hits}, big=${run1.big_destroyed}, small=${run1.small_destroyed}, ticks=${run1.ticks}, rng_used=true, end_reason=${run1.end_reason}`;
  }

  const filename = `${ADAPTER_ID}_${cfg.game}_${cfg.agent_id}_seed${cfg.seed}.json`;
  if (run1.determinism_hash !== run2.determinism_hash || run1.actions_sha256 !== run2.actions_sha256) {
    throw new Error(`Determinism mismatch for ${filename}: ${run1.determinism_hash} vs ${run2.determinism_hash}`);
  }

  const replay = {
    schema_version: "1.0",
    game_id: `${ADAPTER_ID}_${cfg.game}`,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: cfg.seed,
    tick_rate_hz: TICK_HZ,
    actions,
    final_score: run1.score,
    frames_or_moves: run1.ticks,
    metric_label: metricLabel,
    higher_is_better: true,
    determinism_hash: run1.determinism_hash,
    agent_id: cfg.agent_id,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      ...run1,
      agent_tier: cfg.tier,
      solve_elapsed_sec: Number(elapsedSec.toFixed(3)),
    },
  };

  fs.writeFileSync(path.join(OUT_DIR, filename), JSON.stringify(replay) + "\n");

  const row = {
    game: cfg.game,
    level_id: levelId,
    agent_id: cfg.agent_id,
    agent_tier: cfg.tier,
    rng_seed: cfg.seed,
    replay_file: `submissions/runs/${filename}`,
    solved: run1.solved,
    end_reason: run1.end_reason,
    score: run1.score,
    deaths: run1.deaths,
    ticks: run1.ticks,
    coins: run1.coins ?? null,
    race_time_sec: run1.race_time_sec ?? null,
    best_lap_sec: run1.best_lap_sec ?? null,
    off_road_ticks: run1.off_road_ticks ?? null,
    collisions: run1.collisions ?? null,
    shots_fired: run1.shots_fired ?? null,
    hits: run1.hits ?? null,
    big_destroyed: run1.big_destroyed ?? null,
    small_destroyed: run1.small_destroyed ?? null,
    rng_used: run1.rng_used !== false,
    determinism_hash: run1.determinism_hash,
    actions_sha256: run1.actions_sha256,
    verified_double_run: true,
    solve_elapsed_sec: Number(elapsedSec.toFixed(3)),
  };
  summary.runs.push(row);
  console.log(
    `[${cfg.game} | ${cfg.agent_id} seed=${cfg.seed}] solved=${row.solved} score=${row.score} ticks=${row.ticks} end=${row.end_reason} hash=${row.determinism_hash.slice(0, 19)}... (${row.solve_elapsed_sec}s)`
  );
}

fs.writeFileSync(path.join(ADAPTER_DIR, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log("WROTE summary.json with", summary.runs.length, "verified double-run replays.");
