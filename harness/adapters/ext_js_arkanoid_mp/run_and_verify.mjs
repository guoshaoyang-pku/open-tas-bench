import fs from "node:fs";
import path from "node:path";
import {
  COMMIT_SHA,
  GAME_ID,
  INITIAL_LIVES,
  LICENSE,
  REPO,
  STAGE_DEFS,
  TICK_RATE_HZ,
  getUpstreamModuleHashes,
  replayActions,
  runPolicy,
} from "./adapter.mjs";

const RUNS_DIR = "/tmp/open-tas-bench/submissions/runs";
const OUT_DIR = "/tmp/open-tas-bench/harness/adapters/ext_js_arkanoid_mp";
fs.mkdirSync(RUNS_DIR, { recursive: true });

const modHashes = getUpstreamModuleHashes();
const nowIso = new Date().toISOString();
const results = [];

for (const stage of STAGE_DEFS) {
  for (const policy of ["baseline", "tas"]) {
    const t0 = performance.now();
    const run = runPolicy(stage, policy);
    const rep1 = replayActions(stage, run.actions, run.ticks);
    const rep2 = replayActions(stage, run.actions, run.ticks);
    const elapsedMs = Math.round(performance.now() - t0);

    const hashMatch =
      run.determinism_hash === rep1.determinism_hash &&
      rep1.determinism_hash === rep2.determinism_hash;
    if (!hashMatch) {
      throw new Error(
        `Determinism mismatch on ${stage.id} ${policy}: run=${run.determinism_hash} rep1=${rep1.determinism_hash} rep2=${rep2.determinism_hash}`,
      );
    }

    const agentId =
      policy === "tas"
        ? "tas_predictive_aim_edge_60hz"
        : "baseline_center_track_60hz";
    const fileName = `${GAME_ID}_${stage.id}_${policy}_s${stage.seed}.json`;
    const filePath = path.join(RUNS_DIR, fileName);

    const record = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: stage.id,
      rng_seed: stage.seed,
      tick_rate_hz: TICK_RATE_HZ,
      actions: run.actions,
      final_score: run.final_score,
      frames_or_moves: run.ticks,
      metric_label: "stage_clear_score_and_ticks",
      higher_is_better: true,
      determinism_hash: run.determinism_hash,
      agent_id: agentId,
      verified_at: nowIso,
      verified_double_run: true,
      notes: `${REPO} (${LICENSE}) ${stage.title} [${policy}]: cleared=${run.cleared}, score=${run.final_score}, ticks=${run.ticks} (${(run.ticks / TICK_RATE_HZ).toFixed(2)}s), misses=${run.misses}, lives=${run.lives_remaining}/${INITIAL_LIVES}, rle_actions=${run.actions.length}`,
      extra: {
        repo: REPO,
        license: LICENSE,
        stage_title: stage.title,
        round: stage.round,
        cleared: run.cleared,
        phase: run.phase,
        misses: run.misses,
        lives_remaining: run.lives_remaining,
        initial_lives: INITIAL_LIVES,
        initial_destructible: run.initial_destructible,
        remaining_destructible: run.remaining_destructible,
        bricks_broken: run.bricks_broken,
        capsules_caught: run.capsules_caught,
        boss_hp_remaining: run.boss_hp_remaining,
        boss_hits: run.boss_hits,
        rle_action_count: run.actions.length,
        upstream_sim_hashes: modHashes,
        zero_miss: run.misses === 0,
        replay_verified_double_run: hashMatch,
        wall_ms: elapsedMs,
      },
    };

    fs.writeFileSync(filePath, JSON.stringify(record, null, 2) + "\n");
    results.push({
      stage: stage.id,
      policy,
      cleared: run.cleared,
      score: run.final_score,
      ticks: run.ticks,
      secs: Number((run.ticks / TICK_RATE_HZ).toFixed(2)),
      misses: run.misses,
      lives: run.lives_remaining,
      rem_bricks: run.remaining_destructible,
      boss_hp: run.boss_hp_remaining,
      caps: run.capsules_caught,
      rle: run.actions.length,
      sha256: run.determinism_hash,
      file: fileName,
    });
    console.log(
      `${stage.id.padEnd(10)} ${policy.padEnd(8)} cleared=${String(run.cleared).padEnd(5)} score=${String(run.final_score).padStart(5)} ticks=${String(run.ticks).padStart(5)} (${(run.ticks / TICK_RATE_HZ).toFixed(1).padStart(5)}s) miss=${run.misses} lives=${run.lives_remaining} rem=${String(run.remaining_destructible).padStart(2)} bossHP=${run.boss_hp_remaining ?? "-"} caps=${run.capsules_caught} rle=${String(run.actions.length).padStart(4)} hash=${run.determinism_hash.slice(0, 19)}...`,
    );
  }
}

fs.writeFileSync(
  path.join(OUT_DIR, "summary.json"),
  JSON.stringify(
    {
      game_id: GAME_ID,
      repo: REPO,
      commit_sha: COMMIT_SHA,
      license: LICENSE,
      tick_rate_hz: TICK_RATE_HZ,
      verified_at: nowIso,
      upstream_sim_hashes: modHashes,
      results,
    },
    null,
    2,
  ) + "\n",
);
console.log("ALL_VERIFIED_OK");
