import fs from "node:fs";
import path from "node:path";
import {
  COMMIT_SHA,
  TICK_RATE_HZ,
  LANDER_GAME_ID,
  LANDER_LEVEL_ID,
  GLIDE_GAME_ID,
  GLIDE_LEVEL_ID,
  ASTRO_GAME_ID,
  ASTRO_LEVEL_ID,
  replayLander,
  replayGlide,
  replayAstro,
} from "./adapter.mjs";
import {
  solveLanderBaseline,
  solveLanderTAS,
  solveGlideBaseline,
  solveGlideTAS,
  solveAstroBaseline,
  solveAstroTAS,
} from "./solver.mjs";

const RUNS_DIR = path.resolve("./runs");
fs.mkdirSync(RUNS_DIR, { recursive: true });

const SEEDS = [42, 99];

const JOBS = [
  {
    game_id: LANDER_GAME_ID,
    level_id: LANDER_LEVEL_ID,
    metric_label: "Score (higher is better; stage 3 wind, fuel+soft bonuses)",
    replay: replayLander,
    solvers: [
      { agent_id: "baseline_pid", tier: "baseline", fn: solveLanderBaseline },
      { agent_id: "tas_fuel_optimal", tier: "tas", fn: solveLanderTAS },
    ],
  },
  {
    game_id: GLIDE_GAME_ID,
    level_id: GLIDE_LEVEL_ID,
    metric_label: "Score (higher is better; 1500m target + orb streak bonus up to x8)",
    replay: replayGlide,
    solvers: [
      { agent_id: "baseline_center_track", tier: "baseline", fn: solveGlideBaseline },
      { agent_id: "tas_orb_lookahead", tier: "tas", fn: solveGlideTAS },
    ],
  },
  {
    game_id: ASTRO_GAME_ID,
    level_id: ASTRO_LEVEL_ID,
    metric_label: "Score (higher is better; target 3 waves cleared, 0 deaths)",
    replay: replayAstro,
    solvers: [
      { agent_id: "baseline_spin_fire", tier: "baseline", fn: solveAstroBaseline },
      { agent_id: "tas_lead_evade", tier: "tas", fn: solveAstroTAS },
    ],
  },
];

const results = [];
let allVerified = true;

for (const job of JOBS) {
  for (const solver of job.solvers) {
    for (const seed of SEEDS) {
      const t0 = performance.now();
      const actions = solver.fn(seed);
      const solveElapsedSec = +((performance.now() - t0) / 1000).toFixed(3);

      // Double-run determinism verification
      const r1 = job.replay(seed, actions);
      const r2 = job.replay(seed, actions);
      const match =
        r1.determinism_hash === r2.determinism_hash &&
        r1.actions_sha256 === r2.actions_sha256 &&
        r1.final_score === r2.final_score &&
        r1.frames_or_moves === r2.frames_or_moves;

      if (!match) {
        allVerified = false;
        console.error(`DETERMINISM MISMATCH: ${job.game_id} ${solver.agent_id} seed=${seed}`);
      }

      const trimmedActions = actions.slice(0, r1.frames_or_moves);
      const record = {
        schema_version: "1.0",
        game_id: job.game_id,
        commit_sha: COMMIT_SHA,
        level_id: job.level_id,
        rng_seed: seed,
        tick_rate_hz: TICK_RATE_HZ,
        actions: trimmedActions,
        final_score: r1.final_score,
        frames_or_moves: r1.frames_or_moves,
        metric_label: job.metric_label,
        higher_is_better: true,
        determinism_hash: r1.determinism_hash,
        agent_id: solver.agent_id,
        verified_at: new Date().toISOString(),
        verified_double_run: match,
        notes: JSON.stringify(r1.extra),
        extra: {
          ...r1.extra,
          agent_tier: solver.tier,
          actions_sha256: r1.actions_sha256,
          solve_elapsed_sec: solveElapsedSec,
        },
      };

      const filename = `${job.game_id}_${solver.agent_id}_seed${seed}.json`;
      fs.writeFileSync(path.join(RUNS_DIR, filename), JSON.stringify(record));

      results.push({
        file: filename,
        game_id: job.game_id,
        agent_id: solver.agent_id,
        tier: solver.tier,
        seed,
        solved: r1.solved,
        score: r1.final_score,
        ticks: r1.frames_or_moves,
        verified: match,
        determinism_hash: r1.determinism_hash,
        actions_sha256: r1.actions_sha256,
        solve_sec: solveElapsedSec,
        extra: r1.extra,
      });

      console.log(
        `${match ? "OK" : "FAIL"} | ${job.game_id.padEnd(24)} | ${solver.agent_id.padEnd(22)} | seed=${seed} | solved=${String(r1.solved).padEnd(5)} | score=${String(r1.final_score).padStart(5)} | ticks=${String(r1.frames_or_moves).padStart(5)} | ${solveElapsedSec}s`,
      );
    }
  }
}

fs.writeFileSync("./summary.json", JSON.stringify({ all_verified: allVerified, runs: results }, null, 2));
if (!allVerified) process.exit(1);
