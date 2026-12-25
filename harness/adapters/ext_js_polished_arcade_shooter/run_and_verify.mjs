import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  UPSTREAM_REPO,
  COMMIT_SHA,
  UPSTREAM_LICENSE,
  TICK_RATE_HZ,
  MAX_TICKS,
  createEnv,
  replayActions,
  hashActions,
} from "./adapter.mjs";
import {
  chooseBaselineIdleShoot,
  chooseBaselineSweepShoot,
  chooseTasAction,
} from "./solver.mjs";

const OUT_DIR = process.argv[2] || "/tmp/open-tas-ext-batch26/work_polished_arcade_shooter/runs";
mkdirSync(OUT_DIR, { recursive: true });

async function runAgent({ name, levelId, seed, mode, difficulty, agentId, choose, maxTicks = MAX_TICKS }) {
  const t0 = Date.now();
  const env = await createEnv({ seed, mode, difficulty, aircraft: "falcon", weapon: "standard" });
  const actions = [];
  for (let tick = 0; tick < maxTicks && env.g.state === "playing"; tick++) {
    const mask = choose(env, tick);
    actions.push(mask);
    env.step(mask);
  }
  const wallMs = Date.now() - t0;
  const run1Metrics = env.getMetrics();
  const run1Hash = env.snapshotHash();
  const actionsSha = hashActions(actions);

  // Double-run determinism verification.
  const r2 = await replayActions(actions, { seed, mode, difficulty, aircraft: "falcon", weapon: "standard" });
  const doubleMatch = run1Hash === r2.determinism_hash && actionsSha === r2.actions_sha256;
  if (!doubleMatch) {
    throw new Error(`Determinism mismatch for ${name}: ${run1Hash} vs ${r2.determinism_hash}`);
  }

  const hitCap = env.g.state === "playing" && actions.length >= maxTicks;
  const outcome = run1Metrics.victory ? "victory" : hitCap ? "tick_cap" : "gameover";

  const submission = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: run1Metrics.score,
    frames_or_moves: run1Metrics.ticks,
    metric_label: "score",
    higher_is_better: true,
    determinism_hash: run1Hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: doubleMatch,
    notes: `${agentId} on ${mode}/${difficulty} (seed=${seed}, falcon/standard, no bomb exploit).`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
      mode,
      difficulty,
      aircraft: "falcon",
      weapon: "standard",
      agent_tier: agentId.includes("baseline") ? "baseline" : "tas",
      solved: !!run1Metrics.victory,
      victory: !!run1Metrics.victory,
      outcome,
      deaths: run1Metrics.deaths,
      hits_taken: run1Metrics.hits_taken,
      wave: run1Metrics.wave,
      max_wave: run1Metrics.max_wave,
      stages_cleared: run1Metrics.stages_cleared,
      boss_kills: run1Metrics.boss_kills,
      enemies_killed: run1Metrics.enemies_killed,
      shots_fired: run1Metrics.shots_fired,
      shots_hit: run1Metrics.shots_hit,
      damage_dealt: run1Metrics.damage_dealt,
      max_combo: run1Metrics.max_combo,
      graze: run1Metrics.graze,
      hp_end: run1Metrics.hp_end,
      max_hp_end: run1Metrics.max_hp_end,
      max_bullets_on_screen: run1Metrics.max_bullets_on_screen,
      wall_ms: wallMs,
      actions_sha256: actionsSha,
    },
  };

  const outFile = path.join(OUT_DIR, `${GAME_ID}_${name}.json`);
  writeFileSync(outFile, JSON.stringify(submission));
  return {
    name,
    file: path.basename(outFile),
    seed,
    score: run1Metrics.score,
    wave: run1Metrics.wave,
    stages_cleared: run1Metrics.stages_cleared,
    boss_kills: run1Metrics.boss_kills,
    deaths: run1Metrics.deaths,
    hits_taken: run1Metrics.hits_taken,
    victory: run1Metrics.victory,
    outcome,
    ticks: run1Metrics.ticks,
    enemies_killed: run1Metrics.enemies_killed,
    max_combo: run1Metrics.max_combo,
    graze: run1Metrics.graze,
    hp_end: run1Metrics.hp_end,
    determinism_hash: run1Hash,
    actions_sha256: actionsSha,
    verified_double_run: doubleMatch,
    wall_ms: wallMs,
  };
}

const results = [];
for (const seed of [42, 99]) {
  results.push(await runAgent({
    name: `baseline_idle_shoot_s${seed}`,
    levelId: `story_normal_s${seed}`,
    seed,
    mode: "story",
    difficulty: "normal",
    agentId: "baseline_idle_shoot",
    choose: () => chooseBaselineIdleShoot(),
  }));
  results.push(await runAgent({
    name: `baseline_sweep_shoot_s${seed}`,
    levelId: `story_normal_s${seed}`,
    seed,
    mode: "story",
    difficulty: "normal",
    agentId: "baseline_sweep_shoot",
    choose: (_env, tick) => chooseBaselineSweepShoot(tick),
  }));
  results.push(await runAgent({
    name: `rolling_mpc_tas_s${seed}`,
    levelId: `story_normal_s${seed}`,
    seed,
    mode: "story",
    difficulty: "normal",
    agentId: "rolling_mpc_beam_tas",
    choose: (env) => chooseTasAction(env),
  }));
}

writeFileSync(path.join(OUT_DIR, "summary.json"), JSON.stringify({ game_id: GAME_ID, commit_sha: COMMIT_SHA, results }, null, 2));
console.log(JSON.stringify(results, null, 2));
