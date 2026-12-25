import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  GAME_ID,
  COMMIT_SHA,
  LEVEL_ID,
  TICK_RATE_HZ,
  TARGET_WAVES,
  DIFFICULTY,
  MAX_TICKS,
  simulate,
} from "./adapter.mjs";
import {
  baselineNoopPolicy,
  makeBaselineBuiltinAiPolicy,
  tasBeamDodgePolicy,
  tasHighScorePolicy,
} from "./solver.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(__dirname, "runs");
fs.mkdirSync(OUT_DIR, { recursive: true });

const AGENTS = [
  { id: "baseline_noop", tier: "baseline", policy: baselineNoopPolicy, seeds: [42] },
  { id: "baseline_builtin_ai", tier: "baseline", policyFactory: makeBaselineBuiltinAiPolicy, seeds: [42, 99] },
  { id: "tas_beam_dodge", tier: "tas", policy: tasBeamDodgePolicy, seeds: [42, 99] },
  { id: "tas_high_score", tier: "tas", policy: tasHighScorePolicy, seeds: [42, 99] },
];

const results = [];

for (const agent of AGENTS) {
  for (const seed of agent.seeds) {
    const t0 = performance.now();
    const policy = agent.policyFactory ? agent.policyFactory(seed) : agent.policy;
    const run1 = simulate({ seed, difficulty: DIFFICULTY, targetWaves: TARGET_WAVES, maxTicks: MAX_TICKS, policy });
    const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(3));

    const run2 = simulate({ seed, difficulty: DIFFICULTY, targetWaves: TARGET_WAVES, maxTicks: MAX_TICKS, actions: run1.actions });
    const verified =
      run1.determinism_hash === run2.determinism_hash &&
      run1.actions_sha256 === run2.actions_sha256 &&
      run1.score === run2.score &&
      run1.ticks === run2.ticks &&
      run1.waves_cleared === run2.waves_cleared &&
      run1.deaths === run2.deaths;

    if (!verified) {
      console.error(`DETERMINISM MISMATCH for ${agent.id} seed${seed}`);
      process.exit(1);
    }

    const fileName = `${GAME_ID}_${agent.id}_seed${seed}.json`;
    const submission = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: LEVEL_ID,
      rng_seed: seed,
      tick_rate_hz: TICK_RATE_HZ,
      actions: run1.actions,
      final_score: run1.score,
      frames_or_moves: run1.ticks,
      metric_label: "Score (higher is better; target 3 waves cleared, 0 deaths)",
      higher_is_better: true,
      determinism_hash: run1.determinism_hash,
      agent_id: agent.id,
      verified_at: new Date().toISOString(),
      verified_double_run: true,
      notes: `waves_cleared=${run1.waves_cleared}/${TARGET_WAVES}, deaths=${run1.deaths}, kills=${run1.kills}, ufos=${run1.ufos_killed}, shots=${run1.shots_fired}, acc=${(run1.accuracy * 100).toFixed(1)}%, end_reason=${run1.end_reason}`,
      extra: {
        agent_tier: agent.tier,
        difficulty: DIFFICULTY,
        solved: run1.solved,
        end_reason: run1.end_reason,
        waves_cleared: run1.waves_cleared,
        wave_reached: run1.wave_reached,
        wave_clear_ticks: run1.wave_clear_ticks,
        deaths: run1.deaths,
        lives_remaining: run1.lives_remaining,
        shots_fired: run1.shots_fired,
        hits: run1.hits,
        misses: run1.misses,
        accuracy: run1.accuracy,
        kills: run1.kills,
        aliens_killed: run1.aliens_killed,
        ufos_killed: run1.ufos_killed,
        powerups_collected: run1.powerups_collected,
        actions_sha256: run1.actions_sha256,
        solve_elapsed_sec: elapsedSec,
      },
    };

    fs.writeFileSync(path.join(OUT_DIR, fileName), JSON.stringify(submission));
    results.push({
      file: fileName,
      agent_id: agent.id,
      tier: agent.tier,
      seed,
      score: run1.score,
      ticks: run1.ticks,
      waves_cleared: run1.waves_cleared,
      wave_clear_ticks: run1.wave_clear_ticks,
      deaths: run1.deaths,
      kills: run1.kills,
      ufos: run1.ufos_killed,
      shots: run1.shots_fired,
      accuracy: run1.accuracy,
      solved: run1.solved,
      end_reason: run1.end_reason,
      verified_double_run: true,
      determinism_hash: run1.determinism_hash,
      actions_sha256: run1.actions_sha256,
      elapsed_sec: elapsedSec,
    });
    console.log(
      `[OK] ${agent.id.padEnd(20)} seed=${seed} score=${String(run1.score).padStart(5)} waves=${run1.waves_cleared}/${TARGET_WAVES} kills=${String(run1.kills).padStart(3)} ufos=${run1.ufos_killed} deaths=${run1.deaths} shots=${String(run1.shots_fired).padStart(3)} acc=${(run1.accuracy * 100).toFixed(1)}% ticks=${run1.ticks} end=${run1.end_reason} (${elapsedSec}s)`
    );
  }
}

fs.writeFileSync(
  path.join(__dirname, "summary.json"),
  JSON.stringify({ game_id: GAME_ID, commit_sha: COMMIT_SHA, level_id: LEVEL_ID, results }, null, 2)
);
