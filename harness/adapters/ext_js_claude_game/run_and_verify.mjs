import fs from "node:fs";
import path from "node:path";
import { SCENARIOS, TICK_RATE_HZ, doubleRunVerify } from "./core/sim_runner.mjs";
import { runBaseline } from "./solvers/baseline.mjs";
import { solveTAS } from "./solvers/tas_solver.mjs";

const REPO_ROOT = "/tmp/open-tas-bench";
const ADAPTER_DIR = path.join(REPO_ROOT, "harness/adapters/ext_js_claude_game");
const RUNS_DIR = path.join(REPO_ROOT, "submissions/runs");
fs.mkdirSync(RUNS_DIR, { recursive: true });

const COMMIT_SHA = "8b02fe3d";
const SEEDS = [42, 99];
const SCENARIO_KEYS = ["fresh_survival", "prestige_wave10"];

function buildSubmission({ scenarioKey, seed, tier, agentId, verifiedRun, solveTimeMs, searchMeta }) {
  const scenario = SCENARIOS[scenarioKey];
  const gameId = `ext_js_claude_game_${scenarioKey}`;
  return {
    schema_version: "1.0",
    game_id: gameId,
    commit_sha: COMMIT_SHA,
    level_id: scenario.level_id,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    final_score: verifiedRun.finalMetricValue,
    frames_or_moves: verifiedRun.frames,
    metric_label: scenario.metric_label,
    higher_is_better: scenario.higher_is_better,
    determinism_hash: verifiedRun.determinism_hash,
    actions_sha256: verifiedRun.actions_sha256,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `Double-run verified headless simulation of mdkess/claude-game (${COMMIT_SHA}) ${scenarioKey} (${tier}, seed=${seed})`,
    actions: verifiedRun.actions,
    extra: {
      tier,
      solved: verifiedRun.solved,
      end_reason: verifiedRun.endReason,
      solve_time_ms: solveTimeMs,
      actions_sha256: verifiedRun.actions_sha256,
      score: verifiedRun.score,
      max_wave: verifiedRun.maxWave,
      waves_cleared: verifiedRun.wavesCleared,
      kills: verifiedRun.kills,
      enemies_killed_by_type: verifiedRun.enemiesKilledByType,
      damage_taken: verifiedRun.damageTaken,
      damage_dealt: verifiedRun.damageDealt,
      leaks: verifiedRun.leaks,
      gold_earned: verifiedRun.goldEarned,
      gold_spent: verifiedRun.goldSpent,
      essence_earned: verifiedRun.essenceEarned,
      final_hp: verifiedRun.finalHp,
      max_hp: verifiedRun.maxHp,
      perfect_wave_streak: verifiedRun.perfectWaveStreak,
      speed_boosts_used: verifiedRun.speedBoostsUsed,
      upgrades_purchased: verifiedRun.upgradesPurchased,
      upgrade_levels: verifiedRun.upgradeLevels,
      time_s: verifiedRun.timeS,
      search_meta: searchMeta || null,
      wave_checkpoints: verifiedRun.waveCheckpoints,
    },
  };
}

const summaryRuns = [];

for (const scenarioKey of SCENARIO_KEYS) {
  const scenario = SCENARIOS[scenarioKey];
  for (const seed of SEEDS) {
    // 1. Baseline
    const t0 = Date.now();
    const baseRaw = runBaseline(scenarioKey, seed);
    const baseMs = Date.now() - t0;
    const baseVerified = doubleRunVerify({ scenarioKey, seed, actions: baseRaw.actions });
    const baseSub = buildSubmission({
      scenarioKey,
      seed,
      tier: "baseline",
      agentId: "baseline_balanced_nosb",
      verifiedRun: baseVerified,
      solveTimeMs: baseMs,
      searchMeta: { strategy: "upstream_balanced_6f_no_speedboost" },
    });
    const baseFile = `ext_js_claude_game_${scenarioKey}_baseline_s${seed}.json`;
    fs.writeFileSync(path.join(RUNS_DIR, baseFile), JSON.stringify(baseSub, null, 2));

    // 2. TAS-optimized
    const t1 = Date.now();
    const { result: tasRaw, searchMeta } = solveTAS(scenarioKey, seed, scenario.higher_is_better);
    const tasMs = Date.now() - t1;
    const tasVerified = doubleRunVerify({ scenarioKey, seed, actions: tasRaw.actions });
    const tasSub = buildSubmission({
      scenarioKey,
      seed,
      tier: "tas",
      agentId: "tas_param_hillclimb",
      verifiedRun: tasVerified,
      solveTimeMs: tasMs,
      searchMeta,
    });
    const tasFile = `ext_js_claude_game_${scenarioKey}_tas_s${seed}.json`;
    fs.writeFileSync(path.join(RUNS_DIR, tasFile), JSON.stringify(tasSub, null, 2));

    const entry = {
      scenario: scenarioKey,
      seed,
      baseline: {
        file: baseFile,
        solved: baseVerified.solved,
        end_reason: baseVerified.endReason,
        final_metric: baseVerified.finalMetricValue,
        score: baseVerified.score,
        frames: baseVerified.frames,
        time_s: baseVerified.timeS,
        max_wave: baseVerified.maxWave,
        waves_cleared: baseVerified.wavesCleared,
        damage_taken: baseVerified.damageTaken,
        kills: baseVerified.kills,
        speed_boosts_used: baseVerified.speedBoostsUsed,
        upgrades_purchased: baseVerified.upgradesPurchased,
        determinism_hash: baseVerified.determinism_hash,
        actions_sha256: baseVerified.actions_sha256,
        solve_time_ms: baseMs,
      },
      tas: {
        file: tasFile,
        solved: tasVerified.solved,
        end_reason: tasVerified.endReason,
        final_metric: tasVerified.finalMetricValue,
        score: tasVerified.score,
        frames: tasVerified.frames,
        time_s: tasVerified.timeS,
        max_wave: tasVerified.maxWave,
        waves_cleared: tasVerified.wavesCleared,
        damage_taken: tasVerified.damageTaken,
        kills: tasVerified.kills,
        speed_boosts_used: tasVerified.speedBoostsUsed,
        upgrades_purchased: tasVerified.upgradesPurchased,
        determinism_hash: tasVerified.determinism_hash,
        actions_sha256: tasVerified.actions_sha256,
        solve_time_ms: tasMs,
        search_meta: searchMeta,
      },
      delta_score: tasVerified.score - baseVerified.score,
      delta_frames: tasVerified.frames - baseVerified.frames,
      delta_wave: tasVerified.maxWave - baseVerified.maxWave,
      delta_damage: Math.round((tasVerified.damageTaken - baseVerified.damageTaken) * 1000) / 1000,
    };
    summaryRuns.push(entry);
    console.log(
      `[${scenarioKey} s${seed}] ` +
        `BASE: solved=${baseVerified.solved} w=${baseVerified.maxWave} score=${baseVerified.score} frames=${baseVerified.frames} dmg=${baseVerified.damageTaken} | ` +
        `TAS: solved=${tasVerified.solved} w=${tasVerified.maxWave} score=${tasVerified.score} frames=${tasVerified.frames} dmg=${tasVerified.damageTaken} boosts=${tasVerified.speedBoostsUsed} ` +
        `(${searchMeta.bestCfgName}, evals=${searchMeta.evals}, tapeImp=${searchMeta.tapeImprovements}, ${tasMs}ms)`
    );
  }
}

const summary = {
  adapter: "ext_js_claude_game",
  upstream_repo: "https://github.com/mdkess/claude-game",
  license: "MIT",
  commit_sha: COMMIT_SHA,
  tick_rate_hz: TICK_RATE_HZ,
  generated_at: new Date().toISOString(),
  total_runs: summaryRuns.length * 2,
  verified_double_run_count: summaryRuns.length * 2,
  runs: summaryRuns,
};
fs.writeFileSync(path.join(ADAPTER_DIR, "summary.json"), JSON.stringify(summary, null, 2));
console.log("Wrote summary.json and", summaryRuns.length * 2, "verified replay JSONs.");
