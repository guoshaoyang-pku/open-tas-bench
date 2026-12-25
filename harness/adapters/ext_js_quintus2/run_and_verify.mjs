import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  COMMIT_SHA,
  TICK_HZ,
  replayArtillery,
  replayBreakout,
  replaySpaceShooter,
} from "./adapter.mjs";
import { solveArtilleryBaseline, solveArtilleryTAS } from "./solvers/artillery.mjs";
import { solveBreakoutBaseline, solveBreakoutTAS } from "./solvers/breakout.mjs";
import { solveShooterBaseline, solveShooterTAS } from "./solvers/space-shooter.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(__dirname, "runs");
fs.mkdirSync(OUT_DIR, { recursive: true });

const SEEDS = [42, 99];
const NOW = new Date().toISOString();

function verifyDoubleRun(label, replayFn, seed, actions) {
  const r1 = replayFn(seed, actions);
  const r2 = replayFn(seed, actions);
  if (r1.determinism_hash !== r2.determinism_hash) {
    throw new Error(`Determinism mismatch for ${label}: ${r1.determinism_hash} != ${r2.determinism_hash}`);
  }
  if (r1.actions_sha256 !== r2.actions_sha256) {
    throw new Error(`Actions SHA-256 mismatch for ${label}: ${r1.actions_sha256} != ${r2.actions_sha256}`);
  }
  return r1;
}

function writeRun(filename, payload) {
  const full = path.join(OUT_DIR, filename);
  fs.writeFileSync(full, JSON.stringify(payload, null, 2) + "\n", "utf-8");
  return full;
}

const specs = [
  {
    game: "artillery",
    game_id: "ext_js_quintus2_artillery",
    level_prefix: "round",
    metric_label: "score (direct hits + ammo bonus)",
    replay: replayArtillery,
    baseline: { agent_id: "baseline_simple", fn: solveArtilleryBaseline },
    tas: { agent_id: "tas_ballistic_opt", fn: solveArtilleryTAS },
  },
  {
    game: "breakout",
    game_id: "ext_js_quintus2_breakout",
    level_prefix: "levels_1_3",
    metric_label: "score (3 levels)",
    replay: replayBreakout,
    baseline: { agent_id: "baseline_track", fn: solveBreakoutBaseline },
    tas: { agent_id: "tas_predictive_opt", fn: solveBreakoutTAS },
  },
  {
    game: "space_shooter",
    game_id: "ext_js_quintus2_space_shooter",
    level_prefix: "waves_60s",
    metric_label: "score (60s waves)",
    replay: replaySpaceShooter,
    baseline: { agent_id: "baseline_sweep", fn: solveShooterBaseline },
    tas: { agent_id: "tas_dodge_aim_opt", fn: solveShooterTAS },
  },
];

const summary = {
  adapter_id: "ext_js_quintus2",
  upstream_repo: "https://github.com/cykod/quintus2",
  commit_sha: COMMIT_SHA,
  license: "MIT",
  verified_at: NOW,
  runs: [],
};

for (const spec of specs) {
  for (const seed of SEEDS) {
    for (const [tier, cfg] of [["baseline", spec.baseline], ["tas", spec.tas]]) {
      const t0 = performance.now();
      const actions = cfg.fn(seed);
      const dtMs = Math.round(performance.now() - t0);
      const res = verifyDoubleRun(`${spec.game}_s${seed}_${tier}`, spec.replay, seed, actions);
      const trimmedActions = actions.slice(0, res.ticks);
      // Re-verify trimmed actions match identical hash
      const resTrimmed = verifyDoubleRun(`${spec.game}_s${seed}_${tier}_trimmed`, spec.replay, seed, trimmedActions);
      if (resTrimmed.determinism_hash !== res.determinism_hash) {
        throw new Error(`Trimmed determinism hash mismatch for ${spec.game}_s${seed}_${tier}`);
      }

      const filename = `ext_js_quintus2_${spec.game}_${tier}_s${seed}.json`;
      const replayJson = {
        schema_version: "1.0",
        game_id: spec.game_id,
        commit_sha: COMMIT_SHA,
        level_id: `${spec.level_prefix}_s${seed}`,
        rng_seed: seed,
        tick_rate_hz: TICK_HZ,
        actions: trimmedActions,
        final_score: resTrimmed.score,
        frames_or_moves: resTrimmed.ticks,
        metric_label: spec.metric_label,
        higher_is_better: true,
        determinism_hash: resTrimmed.determinism_hash,
        actions_sha256: resTrimmed.actions_sha256,
        agent_id: cfg.agent_id,
        verified_at: NOW,
        verified_double_run: true,
        extra: {
          tier,
          game: spec.game,
          solved: resTrimmed.solved,
          end_reason: resTrimmed.end_reason,
          solve_time_ms: dtMs,
          ...(spec.game === "artillery"
            ? {
                won: resTrimmed.won,
                self_destruct: resTrimmed.self_destruct,
                targets_destroyed: resTrimmed.targets_destroyed,
                targets_remaining: resTrimmed.targets_remaining,
                ammo_remaining: resTrimmed.ammo_remaining,
              }
            : {}),
          ...(spec.game === "breakout"
            ? {
                won: resTrimmed.won,
                levels_cleared: resTrimmed.levels_cleared,
                deaths: resTrimmed.deaths,
                lives_remaining: resTrimmed.lives_remaining,
                bricks_broken: resTrimmed.bricks_broken,
                bricks_remaining: resTrimmed.bricks_remaining,
                level_clear_ticks: resTrimmed.level_clear_ticks,
              }
            : {}),
          ...(spec.game === "space_shooter"
            ? {
                wave_reached: resTrimmed.wave_reached,
                waves_cleared: resTrimmed.waves_cleared,
                deaths: resTrimmed.deaths,
                lives_remaining: resTrimmed.lives_remaining,
                dead: resTrimmed.dead,
              }
            : {}),
        },
      };

      writeRun(filename, replayJson);
      console.log(
        `[OK] ${filename} | score=${resTrimmed.score} | frames=${resTrimmed.ticks} | solved=${resTrimmed.solved} | end=${resTrimmed.end_reason} | ${dtMs}ms | hash=${resTrimmed.determinism_hash.slice(0, 19)}...`
      );
      summary.runs.push({
        file: `submissions/runs/${filename}`,
        game: spec.game,
        seed,
        tier,
        agent_id: cfg.agent_id,
        score: resTrimmed.score,
        frames: resTrimmed.ticks,
        solved: resTrimmed.solved,
        end_reason: resTrimmed.end_reason,
        determinism_hash: resTrimmed.determinism_hash,
        actions_sha256: resTrimmed.actions_sha256,
        verified_double_run: true,
        extra: replayJson.extra,
      });
    }
  }
}

fs.writeFileSync(path.join(__dirname, "summary.json"), JSON.stringify(summary, null, 2) + "\n", "utf-8");
console.log(`ALL ${summary.runs.length} RUNS DOUBLE-RUN VERIFIED.`);
