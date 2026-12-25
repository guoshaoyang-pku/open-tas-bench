import fs from "node:fs";
import path from "node:path";
import {
  ADAPTER_ID,
  UPSTREAM_REPO,
  COMMIT_SHA,
  LICENSE,
  SMALL_FLAME_TICK_HZ,
  SMALL_FLAME_MAX_TICKS,
  LUMEN_RATING_BAND,
  replaySmallFlame,
  replayLumen,
  replaySokoban,
} from "./adapter.mjs";
import { solveSmallFlame } from "./solvers/small_flame.mjs";
import { solveLumen } from "./solvers/lumen.mjs";
import { solveSokoban } from "./solvers/sokoban.mjs";

const OUT_DIR = process.env.RUNS_DIR || "/tmp/open-tas-ext-batch36/runs";
const ADAPTER_DIR = path.dirname(new URL(import.meta.url).pathname);
fs.mkdirSync(OUT_DIR, { recursive: true });

const configs = [
  // small-flame: 60 Hz continuous jetpack physics / fuel economy (true TAS physics game)
  { game: "small_flame", agent_id: "baseline_noop", tier: "baseline", seed: 42 },
  { game: "small_flame", agent_id: "builtin_bot", tier: "scripted", seed: 42 },
  { game: "small_flame", agent_id: "builtin_bot", tier: "scripted", seed: 99 },
  { game: "small_flame", agent_id: "tas_fast_gold", tier: "tas", seed: 42 },
  { game: "small_flame", agent_id: "tas_fast_gold", tier: "tas", seed: 99 },
  // lumen: seeded procedural chain-fire prism-beam puzzle (exact 3-spark boards)
  { game: "lumen", agent_id: "baseline_noop", tier: "baseline", seed: 42 },
  { game: "lumen", agent_id: "baseline_greedy", tier: "scripted", seed: 42 },
  { game: "lumen", agent_id: "baseline_greedy", tier: "scripted", seed: 99 },
  { game: "lumen", agent_id: "tas_exact_solver", tier: "tas", seed: 42 },
  { game: "lumen", agent_id: "tas_exact_solver", tier: "tas", seed: 99 },
  // sokoban: 3 handcrafted box-pushing levels chained sequentially
  { game: "sokoban", agent_id: "baseline_noop", tier: "baseline", seed: 42 },
  { game: "sokoban", agent_id: "baseline_greedy", tier: "scripted", seed: 42 },
  { game: "sokoban", agent_id: "baseline_greedy", tier: "scripted", seed: 99 },
  { game: "sokoban", agent_id: "tas_bfs_min_moves", tier: "tas", seed: 42 },
  { game: "sokoban", agent_id: "tas_bfs_min_moves", tier: "tas", seed: 99 },
];

const summary = {
  adapter_id: ADAPTER_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  upstream_license: LICENSE,
  excluded_games: ["snake (none present in hayao-js; strictly excluded)"],
  selected_games: ["small_flame", "lumen", "sokoban"],
  generated_at: new Date().toISOString(),
  runs: [],
};

for (const cfg of configs) {
  let actions, elapsedSec, run1, run2, levelId, tickHz, metricLabel, notes;
  if (cfg.game === "small_flame") {
    ({ actions, elapsedSec } = solveSmallFlame(cfg.agent_id, cfg.seed));
    run1 = replaySmallFlame(cfg.seed, actions, SMALL_FLAME_MAX_TICKS);
    run2 = replaySmallFlame(cfg.seed, actions, SMALL_FLAME_MAX_TICKS);
    levelId = "nightshaft_0death_gold_fast";
    tickHz = SMALL_FLAME_TICK_HZ;
    metricLabel = "Speedrun score (3000 - ticks when won, 0 otherwise; higher is better; 0 deaths, gold fuel >= 0.45)";
    notes = `small_flame won=${run1.won}, deaths=${run1.deaths}, ticks=${run1.ticks}, fuel_at_win=${run1.fuel_at_win}, medal=${run1.medal}, embers=${run1.embers_collected}/${run1.embers_total}, pops=${run1.pops}, rng_used=false, end_reason=${run1.end_reason}`;
  } else if (cfg.game === "lumen") {
    ({ actions, elapsedSec } = solveLumen(cfg.agent_id, cfg.seed));
    run1 = replayLumen(cfg.seed, actions, LUMEN_RATING_BAND);
    run2 = replayLumen(cfg.seed, actions, LUMEN_RATING_BAND);
    levelId = `lumen_6x6_band${LUMEN_RATING_BAND}_exact3`;
    tickHz = 1;
    metricLabel = "Score (prisms_lit*100 + solved bonus + spark efficiency + max cascade wave depth; higher is better)";
    notes = `lumen prisms=${run1.prisms_lit}/${run1.prisms_total}, sparks=${run1.sparks_used}/${run1.sparks_budget}, rating=${run1.level_rating}, max_wave=${run1.max_wave_depth}, total_waves=${run1.total_waves}, rng_used=true, end_reason=${run1.end_reason}`;
  } else {
    ({ actions, elapsedSec } = solveSokoban(cfg.agent_id));
    run1 = replaySokoban(cfg.seed, actions);
    run2 = replaySokoban(cfg.seed, actions);
    levelId = "sokoban_3levels_min_moves";
    tickHz = 1;
    metricLabel = "Score (levels_cleared*1000 + (300 - total_moves) when all 3 cleared; higher is better)";
    notes = `sokoban levels_cleared=${run1.levels_cleared}/${run1.levels_total}, total_moves=${run1.total_moves}, blocked=${run1.blocked_moves}, dead_ends=${run1.dead_ends_hit}, level_moves=${JSON.stringify(run1.level_moves)}, rng_used=false, end_reason=${run1.end_reason}`;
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
    tick_rate_hz: tickHz,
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
    ticks: run1.ticks,
    deaths: run1.deaths ?? 0,
    fuel_at_win: run1.fuel_at_win ?? null,
    medal: run1.medal ?? null,
    embers_collected: run1.embers_collected ?? null,
    prisms_lit: run1.prisms_lit ?? null,
    prisms_total: run1.prisms_total ?? null,
    sparks_used: run1.sparks_used ?? null,
    sparks_budget: run1.sparks_budget ?? null,
    max_wave_depth: run1.max_wave_depth ?? null,
    total_waves: run1.total_waves ?? null,
    levels_cleared: run1.levels_cleared ?? null,
    total_moves: run1.total_moves ?? null,
    rng_used: run1.rng_used !== false,
    determinism_hash: run1.determinism_hash,
    actions_sha256: run1.actions_sha256,
    verified_double_run: true,
    solve_elapsed_sec: Number(elapsedSec.toFixed(3)),
  };
  summary.runs.push(row);
  console.log(
    `[${cfg.game} | ${cfg.agent_id} seed=${cfg.seed}] solved=${row.solved} score=${row.score} ticks=${row.ticks} end=${row.end_reason} hash=${row.determinism_hash.slice(0, 19)}... (${row.solve_elapsed_sec}s)` +
    (cfg.game === "small_flame" ? ` fuel=${row.fuel_at_win} medal=${row.medal}` : "") +
    (cfg.game === "lumen" ? ` prisms=${row.prisms_lit}/${row.prisms_total} sparks=${row.sparks_used}/${row.sparks_budget} maxWave=${row.max_wave_depth}` : "") +
    (cfg.game === "sokoban" ? ` levels=${row.levels_cleared}/3 moves=${row.total_moves}` : "")
  );
}

fs.writeFileSync(path.join(ADAPTER_DIR, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log("WROTE summary.json with", summary.runs.length, "verified double-run replays.");
