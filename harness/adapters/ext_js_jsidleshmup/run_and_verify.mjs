import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  UPSTREAM_REPO,
  UPSTREAM_LICENSE,
  UPSTREAM_COMMIT_SHA,
  TICK_RATE_HZ,
  replayActions,
} from "./adapter.mjs";
import {
  solveBaselineIdle,
  solveBaselineSweep,
  solveTasZeroDeath,
} from "./solver.mjs";

const OUT_DIR = "/tmp/open-tas-ext-js-jsidleshmup/runs";
fs.mkdirSync(OUT_DIR, { recursive: true });

const SEEDS = [42, 99];
const TARGET_STAGES = 1;
const LEVEL_ID = "stage1_boss_clear";

const configs = [
  {
    agent_id: "baseline_idle",
    tier: "baseline",
    fn: (seed) => solveBaselineIdle({ seed, targetStages: TARGET_STAGES, maxTicks: 3200 }),
    notes: "Hold action 0 (auto-fire only, no movement, stays in bottom drain zone y > 468).",
  },
  {
    agent_id: "baseline_sweep",
    tier: "baseline",
    fn: (seed) => solveBaselineSweep({ seed, targetStages: TARGET_STAGES, maxTicks: 3200 }),
    notes: "Climbs above bottom drain zone then patrols horizontally with no bullet dodging.",
  },
  {
    agent_id: "tas_zero_death_clear",
    tier: "tas",
    fn: (seed) => solveTasZeroDeath({ seed, targetStages: TARGET_STAGES, maxTicks: 5800 }),
    notes:
      "Rolling-horizon 2-segment beam/MPC dodge + strategic targeting + power-up intercept + emergency dash (pure bitECS core, zero TFJS).",
  },
];

const summary = [];

for (const cfg of configs) {
  for (const seed of SEEDS) {
    const res = cfg.fn(seed);
    // Double-run determinism verification
    const run1 = replayActions(res.actions, { seed, targetStages: TARGET_STAGES });
    const run2 = replayActions(res.actions, { seed, targetStages: TARGET_STAGES });
    const verified =
      run1.determinism_hash === run2.determinism_hash &&
      run1.actions_sha256 === run2.actions_sha256 &&
      run1.state.score === run2.state.score &&
      run1.state.ticks === run2.state.ticks &&
      run1.state.deaths === run2.state.deaths &&
      run1.state.stagesCleared === run2.state.stagesCleared;

    if (!verified) {
      throw new Error(`Determinism mismatch for ${cfg.agent_id} seed=${seed}`);
    }

    const st = run1.state;
    const filename = `${GAME_ID}_${cfg.agent_id}_seed${seed}.json`;
    const record = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: UPSTREAM_COMMIT_SHA,
      level_id: LEVEL_ID,
      rng_seed: seed,
      tick_rate_hz: TICK_RATE_HZ,
      actions: res.actions.slice(0, st.ticks),
      final_score: st.score,
      frames_or_moves: st.ticks,
      metric_label: "score",
      higher_is_better: true,
      determinism_hash: run1.determinism_hash,
      agent_id: cfg.agent_id,
      verified_at: new Date().toISOString(),
      verified_double_run: true,
      notes: cfg.notes,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_license: UPSTREAM_LICENSE,
        agent_tier: cfg.tier,
        solved: st.victory,
        victory: st.victory,
        stages_cleared: st.stagesCleared,
        deaths: st.deaths,
        hits: st.hits,
        shield_end: st.shield,
        power_end: st.power,
        max_power: st.maxPower,
        graze: st.graze,
        combo_end: st.combo,
        bottom_time_s: Number(st.bottomTime.toFixed(3)),
        boss_spawned: st.bossSpawned,
        boss_hp_at_end: st.bossHp,
        max_enemy_bullets_on_screen: st.maxEnemyBullets,
        solve_ms: res.solve_ms,
        actions_sha256: run1.actions_sha256,
      },
    };
    fs.writeFileSync(path.join(OUT_DIR, filename), JSON.stringify(record));
    const row = {
      file: filename,
      agent_id: cfg.agent_id,
      seed,
      score: st.score,
      stages_cleared: st.stagesCleared,
      deaths: st.deaths,
      ticks: st.ticks,
      victory: st.victory,
      power_end: st.power,
      graze: st.graze,
      max_bullets: st.maxEnemyBullets,
      boss_hp: st.bossHp,
      solve_ms: res.solve_ms,
      determinism_hash: run1.determinism_hash,
      actions_sha256: run1.actions_sha256,
      verified,
    };
    summary.push(row);
    console.log(JSON.stringify(row));
  }
}

fs.writeFileSync(
  "/tmp/open-tas-ext-js-jsidleshmup/summary.json",
  JSON.stringify(summary, null, 2)
);
