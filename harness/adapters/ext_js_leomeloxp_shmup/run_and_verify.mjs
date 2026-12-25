import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  GAME_ID,
  UPSTREAM_REPO,
  COMMIT_SHA,
  LICENSE_SPDX,
  TICK_RATE_HZ,
  runReplay,
} from "./adapter.mjs";
import {
  solveBaselineIdleShoot,
  solveBaselineSweepShoot,
  solveTasZeroDeathClear,
} from "./solver.mjs";

const OUT_RUNS_DIR = path.resolve("./runs");
fs.mkdirSync(OUT_RUNS_DIR, { recursive: true });

const SEEDS = [42, 99];
const MAX_TICKS = 12000;

const AGENTS = [
  {
    id: "baseline_idle_shoot",
    tier: "baseline",
    notes: "Baseline holding KeyZ (shoot) with no movement.",
    fn: (seed) => solveBaselineIdleShoot(seed, MAX_TICKS),
  },
  {
    id: "baseline_sweep_shoot",
    tier: "baseline",
    notes: "Baseline sweeping left/right across the bottom edge while holding KeyZ (shoot).",
    fn: (seed) => solveBaselineSweepShoot(seed, MAX_TICKS),
  },
  {
    id: "tas_zero_death_clear",
    tier: "tas",
    notes: "Headless lookahead shmup TAS solver: prioritizes power-ups to Lv5, intercepts shooters/enemies to reach 10k boss trigger, then lines up spread fire while running exact clone safety lookahead to dodge all bullets/collisions.",
    fn: (seed) => solveTasZeroDeathClear(seed, MAX_TICKS),
  },
];

function sha256OfJson(obj) {
  return "sha256:" + crypto.createHash("sha256").update(JSON.stringify(obj)).digest("hex");
}

const results = [];
const allOk = [];

for (const seed of SEEDS) {
  for (const agent of AGENTS) {
    const t0 = Date.now();
    const res = agent.fn(seed);
    const solveMs = Date.now() - t0;

    // Double-run determinism verification via fresh runReplay
    const r1 = runReplay(res.actions, seed, MAX_TICKS);
    const r2 = runReplay(res.actions, seed, MAX_TICKS);
    const match =
      r1.determinism_hash === r2.determinism_hash &&
      r1.determinism_hash === res.determinism_hash &&
      r1.snapshot.score === r2.snapshot.score &&
      r1.snapshot.tick === r2.snapshot.tick &&
      r1.snapshot.deaths === r2.snapshot.deaths &&
      r1.snapshot.victory === r2.snapshot.victory;

    if (!match) {
      throw new Error(
        `Determinism mismatch for ${agent.id} seed ${seed}: solver=${res.determinism_hash} r1=${r1.determinism_hash} r2=${r2.determinism_hash}`
      );
    }

    const snap = r1.snapshot;
    const actionsSha = sha256OfJson(res.actions);
    const levelId = "stage1_boss_clear";
    const filename = `${GAME_ID}_${agent.id}_seed${seed}.json`;

    const record = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: levelId,
      rng_seed: seed,
      tick_rate_hz: TICK_RATE_HZ,
      actions: res.actions,
      final_score: snap.score,
      frames_or_moves: snap.tick,
      metric_label: "score",
      higher_is_better: true,
      determinism_hash: r1.determinism_hash,
      agent_id: agent.id,
      verified_at: new Date().toISOString(),
      verified_double_run: true,
      notes: agent.notes,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_license: LICENSE_SPDX,
        agent_tier: agent.tier,
        solved: snap.victory,
        victory: snap.victory,
        outcome: snap.outcome,
        deaths: snap.deaths,
        lives_left: snap.livesLeft,
        kill_count: snap.killCount,
        weapon_level_end: snap.weaponLevel,
        boss_spawned: snap.bossSpawned,
        boss_hp_at_end: snap.bossHp,
        max_enemy_bullets_on_screen: snap.maxEnemyBullets,
        solve_ms: solveMs,
        actions_sha256: actionsSha,
      },
    };

    fs.writeFileSync(path.join(OUT_RUNS_DIR, filename), JSON.stringify(record));
    results.push({
      file: filename,
      agent_id: agent.id,
      seed,
      outcome: snap.outcome,
      victory: snap.victory,
      score: snap.score,
      deaths: snap.deaths,
      lives_left: snap.livesLeft,
      ticks: snap.tick,
      kill_count: snap.killCount,
      weapon_level_end: snap.weaponLevel,
      boss_spawned: snap.bossSpawned,
      boss_hp_at_end: snap.bossHp,
      max_enemy_bullets: snap.maxEnemyBullets,
      determinism_hash: r1.determinism_hash,
      actions_sha256: actionsSha,
      double_run_verified: true,
      solve_ms: solveMs,
    });
    allOk.push(match);
    console.log(
      `[OK] ${agent.id} seed=${seed} outcome=${snap.outcome} score=${snap.score} deaths=${snap.deaths} ticks=${snap.tick} wp=${snap.weaponLevel} boss=${snap.bossSpawned ? snap.bossHp : "no"} solve=${solveMs}ms hash=${r1.determinism_hash.slice(0, 18)}...`
    );
  }
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  license_spdx: LICENSE_SPDX,
  tick_rate_hz: TICK_RATE_HZ,
  max_ticks: MAX_TICKS,
  seeds: SEEDS,
  all_double_run_verified: allOk.every(Boolean),
  results,
};

fs.writeFileSync("./summary.json", JSON.stringify(summary, null, 2));
console.log("WROTE summary.json");
