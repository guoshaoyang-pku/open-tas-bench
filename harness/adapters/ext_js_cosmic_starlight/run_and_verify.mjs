/**
 * run_and_verify.mjs — Double-Run SHA-256 Determinism Verifier & Submission Exporter
 * for ext_js_cosmic_starlight (12D229D/cosmic-starlight-shmup @ cc4c39e201a4, MIT).
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  UPSTREAM_REPO,
  UPSTREAM_COMMIT_SHA,
  UPSTREAM_LICENSE,
  TICK_RATE_HZ,
  loadUpstreamSources,
  createAdapter,
} from "./adapter.mjs";
import { runBaseline, runBulletAvoidanceTas } from "./solver.mjs";

const OUT_RUNS_DIR =
  process.env.OUT_RUNS_DIR || "/tmp/open-tas-cosmic-starlight-work/runs";
const OUT_SUMMARY_PATH =
  process.env.OUT_SUMMARY_PATH ||
  "/tmp/open-tas-cosmic-starlight-work/adapter/summary.json";
const MAX_TICKS = Number(process.env.MAX_TICKS || 24000);
const SEEDS = [42, 99];

function sha256OfJson(obj) {
  return (
    "sha256:" +
    crypto.createHash("sha256").update(JSON.stringify(obj)).digest("hex")
  );
}

function replayActions(seed, sources, actions) {
  const adapter = createAdapter(seed, sources, { enableEnemyShots: true });
  for (let i = 0; i < actions.length && !adapter.isDone(); i++) {
    adapter.step(actions[i]);
  }
  return adapter.summary();
}

function buildSubmission(meta, replayResult, actions, verifiedDoubleRun, elapsedSec) {
  const st = replayResult.state;
  return {
    schema_version: "1.0",
    game_id: "ext_js_cosmic_starlight",
    commit_sha: UPSTREAM_COMMIT_SHA,
    level_id: "sector1_to_3_full_clear_0death",
    rng_seed: meta.seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: st.score,
    frames_or_moves: st.tick,
    metric_label: "Score (3-sector bullet-hell survival, 0-death target)",
    higher_is_better: true,
    determinism_hash: replayResult.determinismHash,
    agent_id: meta.agent_id,
    verified_at: new Date().toISOString(),
    verified_double_run: verifiedDoubleRun,
    notes: `${meta.agent_tier} run on ${UPSTREAM_REPO} (${UPSTREAM_COMMIT_SHA.slice(0, 12)}, ${UPSTREAM_LICENSE}, 480x640 60 Hz). Upstream app.js omitted calling handleEnemyShots() inside gameLoop(); adapter injects it in-memory so all enemy/boss danmaku patterns fire.`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
      enemy_shots_enabled: true,
      cleared: st.cleared,
      game_state: st.gameState,
      sector_reached: st.sector,
      wave_reached: st.wave,
      max_wave_key: st.maxWaveKey,
      waves_visited_count: st.wavesVisitedCount,
      enemies_killed: st.enemiesKilled,
      bosses_killed: st.bossesKilled,
      graze_total: st.grazeTotal,
      lives_end: st.lives,
      bombs_end: st.bombs,
      bombs_used: st.bombsUsed,
      shield_end: st.shield,
      shields_broken: st.shieldsBroken,
      hits_taken: st.hitsTaken,
      deaths: st.deaths,
      first_hit_tick: st.firstHitTick,
      first_death_tick: st.firstDeathTick,
      max_bullets_on_screen: st.maxBulletsOnScreen,
      actions_sha256: sha256OfJson(actions),
      elapsed_sec: Number(elapsedSec.toFixed(3)),
    },
  };
}

function main() {
  fs.mkdirSync(OUT_RUNS_DIR, { recursive: true });
  const sources = loadUpstreamSources();

  const configs = [];
  for (const seed of SEEDS) {
    configs.push({
      agent_id: "scripted_sweep_baseline",
      agent_tier: "baseline",
      seed,
      filename: `ext_js_cosmic_starlight_baseline_seed${seed}.json`,
      runner: (adapter) => runBaseline(adapter, MAX_TICKS),
    });
    configs.push({
      agent_id: "bullet_avoidance_dp_tas",
      agent_tier: "tas",
      seed,
      filename: `ext_js_cosmic_starlight_bullet_avoidance_tas_seed${seed}.json`,
      runner: (adapter) => runBulletAvoidanceTas(adapter, MAX_TICKS),
    });
  }

  const summaryRows = [];
  for (const cfg of configs) {
    const t0 = performance.now();
    const adapter1 = createAdapter(cfg.seed, sources, { enableEnemyShots: true });
    const { actions, result: res1 } = cfg.runner(adapter1);
    const elapsedSec = (performance.now() - t0) / 1000;

    // Double-run SHA-256 determinism verification
    const res2 = replayActions(cfg.seed, sources, actions);
    const match =
      res1.determinismHash === res2.determinismHash &&
      res1.state.score === res2.state.score &&
      res1.state.tick === res2.state.tick &&
      res1.state.deaths === res2.state.deaths;

    if (!match) {
      throw new Error(
        `Determinism mismatch on ${cfg.filename}: ${res1.determinismHash} vs ${res2.determinismHash}`
      );
    }

    const sub = buildSubmission(cfg, res1, actions, match, elapsedSec);
    const outPath = path.join(OUT_RUNS_DIR, cfg.filename);
    fs.writeFileSync(outPath, JSON.stringify(sub));

    const st = res1.state;
    console.log(
      `[OK] ${cfg.filename} | score=${st.score} | state=${st.gameState} | wave=${st.maxWaveKey} (${st.wavesVisitedCount} visited) | bosses=${st.bossesKilled} | kills=${st.enemiesKilled} | hits=${st.hitsTaken} | deaths=${st.deaths} | bombsUsed=${st.bombsUsed} | maxBullets=${st.maxBulletsOnScreen} | ticks=${st.tick} | ${elapsedSec.toFixed(2)}s | ${res1.determinismHash}`
    );

    summaryRows.push({
      filename: cfg.filename,
      agent_id: cfg.agent_id,
      seed: cfg.seed,
      score: st.score,
      cleared: st.cleared,
      game_state: st.gameState,
      max_wave_key: st.maxWaveKey,
      waves_visited_count: st.wavesVisitedCount,
      enemies_killed: st.enemiesKilled,
      bosses_killed: st.bossesKilled,
      graze_total: st.grazeTotal,
      hits_taken: st.hitsTaken,
      deaths: st.deaths,
      bombs_used: st.bombsUsed,
      max_bullets_on_screen: st.maxBulletsOnScreen,
      ticks: st.tick,
      verified_double_run: match,
      determinism_hash: res1.determinismHash,
      actions_sha256: sub.extra.actions_sha256,
      elapsed_sec: Number(elapsedSec.toFixed(3)),
    });
  }

  fs.writeFileSync(
    OUT_SUMMARY_PATH,
    JSON.stringify(
      {
        game_id: "ext_js_cosmic_starlight",
        upstream_repo: UPSTREAM_REPO,
        commit_sha: UPSTREAM_COMMIT_SHA,
        license: UPSTREAM_LICENSE,
        enemy_shots_enabled: true,
        max_ticks: MAX_TICKS,
        runs: summaryRows,
      },
      null,
      2
    )
  );
}

main();
