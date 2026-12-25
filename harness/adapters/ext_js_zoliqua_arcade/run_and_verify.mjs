import fs from "node:fs";
import path from "node:path";
import {
  ADAPTER_ID,
  UPSTREAM_REPO,
  COMMIT_SHA,
  LICENSE,
  BREAKOUT_TARGET_LEVELS,
  BREAKOUT_TICK_HZ,
  TETRIS_TARGET_LINES,
  PACMAN_TARGET_LEVEL,
  PACMAN_TICK_HZ,
  replayBreakout,
  replayTetris,
  replayPacman,
} from "./adapter.mjs";
import { solveBreakout } from "./solvers/breakout.mjs";
import { solveTetris } from "./solvers/tetris.mjs";
import { solvePacman } from "./solvers/pacman.mjs";

const OUT_DIR = process.env.RUNS_DIR || "/tmp/open-tas-ext-batch35/runs";
const ADAPTER_DIR = path.dirname(new URL(import.meta.url).pathname);
fs.mkdirSync(OUT_DIR, { recursive: true });

const configs = [
  { game: "breakout", agent_id: "baseline_noop", tier: "baseline", seed: 42 },
  { game: "breakout", agent_id: "builtin_autopilot", tier: "scripted", seed: 42 },
  { game: "breakout", agent_id: "builtin_autopilot", tier: "scripted", seed: 99 },
  { game: "breakout", agent_id: "tas_zero_death_fast", tier: "tas", seed: 42 },
  { game: "breakout", agent_id: "tas_zero_death_fast", tier: "tas", seed: 99 },
  { game: "tetris", agent_id: "baseline_noop", tier: "baseline", seed: 42 },
  { game: "tetris", agent_id: "builtin_autopilot", tier: "scripted", seed: 42 },
  { game: "tetris", agent_id: "builtin_autopilot", tier: "scripted", seed: 99 },
  { game: "tetris", agent_id: "tas_lookahead_hold", tier: "tas", seed: 42 },
  { game: "tetris", agent_id: "tas_lookahead_hold", tier: "tas", seed: 99 },
  { game: "pacman", agent_id: "baseline_noop", tier: "baseline", seed: 42 },
  { game: "pacman", agent_id: "builtin_autopilot", tier: "scripted", seed: 42 },
  { game: "pacman", agent_id: "builtin_autopilot", tier: "scripted", seed: 99 },
  { game: "pacman", agent_id: "tas_zero_death_fast", tier: "tas", seed: 42 },
  { game: "pacman", agent_id: "tas_zero_death_fast", tier: "tas", seed: 99 },
];

const summary = {
  adapter_id: ADAPTER_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  upstream_license: LICENSE,
  excluded_games: ["snake", "invaders (covered by ext_js_zoliqua_invaders)"],
  selected_games: ["breakout", "tetris", "pacman"],
  generated_at: new Date().toISOString(),
  runs: [],
};

for (const cfg of configs) {
  let actions, elapsedSec, run1, run2, levelId, tickHz, metricLabel, notes;
  if (cfg.game === "breakout") {
    ({ actions, elapsedSec } = solveBreakout(cfg.agent_id, cfg.seed, BREAKOUT_TARGET_LEVELS));
    run1 = replayBreakout(cfg.seed, actions, BREAKOUT_TARGET_LEVELS);
    run2 = replayBreakout(cfg.seed, actions, BREAKOUT_TARGET_LEVELS);
    levelId = "breakout_3levels_0death_fast";
    tickHz = BREAKOUT_TICK_HZ;
    metricLabel = "Score (higher is better; target 3 levels cleared, 0 deaths)";
    notes = `breakout levels_cleared=${run1.levels_cleared}/${BREAKOUT_TARGET_LEVELS}, deaths=${run1.deaths}, bricks=${run1.bricks_broken}, powerups=${run1.powerups_caught}, ticks=${run1.ticks}, end_reason=${run1.end_reason}`;
  } else if (cfg.game === "tetris") {
    ({ actions, elapsedSec } = solveTetris(cfg.agent_id, cfg.seed, TETRIS_TARGET_LINES));
    run1 = replayTetris(cfg.seed, actions, TETRIS_TARGET_LINES);
    run2 = replayTetris(cfg.seed, actions, TETRIS_TARGET_LINES);
    levelId = "tetris_40lines_sprint";
    tickHz = 60;
    metricLabel = "Score (higher is better; target 40 lines cleared, 0 deaths)";
    notes = `tetris lines=${run1.lines_cleared}/${TETRIS_TARGET_LINES}, tetrises=${run1.tetrises}, pieces=${run1.pieces_placed}, deaths=${run1.deaths}, actions=${run1.ticks}, end_reason=${run1.end_reason}`;
  } else {
    ({ actions, elapsedSec } = solvePacman(cfg.agent_id, cfg.seed, PACMAN_TARGET_LEVEL));
    run1 = replayPacman(cfg.seed, actions, PACMAN_TARGET_LEVEL);
    run2 = replayPacman(cfg.seed, actions, PACMAN_TARGET_LEVEL);
    levelId = "pacman_level1_0death_fast";
    tickHz = PACMAN_TICK_HZ;
    metricLabel = "Score (higher is better; target level 1 cleared, 0 deaths; upstream has no RNG)";
    notes = `pacman level=${run1.levels_cleared}/${PACMAN_TARGET_LEVEL}, pellets=${run1.pellets_eaten}/${run1.pellets_total}, ghosts=${run1.ghosts_eaten}, deaths=${run1.deaths}, ticks=${run1.ticks}, rng_used=false, end_reason=${run1.end_reason}`;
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
    deaths: run1.deaths,
    ticks: run1.ticks,
    lines_cleared: run1.lines_cleared ?? null,
    tetrises: run1.tetrises ?? null,
    bricks_broken: run1.bricks_broken ?? null,
    levels_cleared: run1.levels_cleared ?? null,
    pellets_eaten: run1.pellets_eaten ?? null,
    ghosts_eaten: run1.ghosts_eaten ?? null,
    rng_used: run1.rng_used !== false,
    determinism_hash: run1.determinism_hash,
    actions_sha256: run1.actions_sha256,
    verified_double_run: true,
    solve_elapsed_sec: Number(elapsedSec.toFixed(3)),
  };
  summary.runs.push(row);
  console.log(
    `[${cfg.game} | ${cfg.agent_id} seed=${cfg.seed}] solved=${row.solved} score=${row.score} deaths=${row.deaths} ticks=${row.ticks} end=${row.end_reason} hash=${row.determinism_hash.slice(0, 19)}... (${row.solve_elapsed_sec}s)`
  );
}

fs.writeFileSync(path.join(ADAPTER_DIR, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log("WROTE summary.json with", summary.runs.length, "verified double-run replays.");
