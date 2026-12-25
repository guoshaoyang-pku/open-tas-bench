/**
 * run_and_verify.mjs — Double-Run SHA-256 Determinism Verifier & Submission Exporter
 * Run with: nice -n 10 PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH" node run_and_verify.mjs
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  UPSTREAM_REPO,
  UPSTREAM_COMMIT_SHA,
  UPSTREAM_LICENSE,
  TICK_RATE_HZ,
  loadUpstreamCore,
  createAdapter,
} from "./adapter.mjs";
import { runBaseline, runBeamPotentialTas } from "./solver.mjs";

const OUT_RUNS_DIR = process.env.OUT_RUNS_DIR || "/tmp/open-tas-mitakihara-work/runs";
const OUT_SUMMARY_PATH = process.env.OUT_SUMMARY_PATH || "/tmp/open-tas-mitakihara-work/adapter/summary.json";
const TARGET_BOSS_WAVE = 5; // Charlotte — Dessert Witch
const MAX_TICKS = 7200;
const SEEDS = [42, 99];

function sha256OfJson(obj) {
  return `sha256:${crypto.createHash("sha256").update(JSON.stringify(obj)).digest("hex")}`;
}

function buildSubmission(meta, replayResult, actions, verifiedDoubleRun, elapsedSec) {
  const st = replayResult.state;
  return {
    schema_version: "1.0",
    game_id: "ext_js_mitakihara_shmup",
    commit_sha: UPSTREAM_COMMIT_SHA,
    level_id: "wave5_charlotte_boss_clear_0death",
    rng_seed: meta.seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: st.score,
    frames_or_moves: st.tick,
    metric_label: "Score (0-death Wave 5 Charlotte Boss Clear)",
    higher_is_better: true,
    determinism_hash: replayResult.determinismHash,
    agent_id: meta.agent_id,
    verified_at: new Date().toISOString(),
    verified_double_run: verifiedDoubleRun,
    notes: `${meta.agent_tier} run on Borealiscodes/Mitakihara-Labyrinth-Arcade (${UPSTREAM_COMMIT_SHA.slice(0, 12)}, MIT, Q16.16 60 Hz, madoka, standard).`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
      character: "madoka",
      difficulty: "standard",
      target_boss_wave: TARGET_BOSS_WAVE,
      solved: Boolean(st.cleared && st.deaths === 0),
      cleared: Boolean(st.cleared),
      end_reason: st.endReason,
      wave_reached: st.wave,
      kills_total: st.killsTotal,
      boss_reached: st.bossReached,
      bosses_defeated: st.bossesDefeated,
      boss_hp_at_end: st.bossHpAtEnd,
      deaths: st.deaths,
      hits_taken: st.hitsTaken,
      first_hit_tick: st.firstHitTick,
      first_death_tick: st.firstDeathTick,
      grazed_bullets: st.grazedBullets,
      max_bullets_on_screen: st.maxBulletsOnScreen,
      total_bullets_spawned: st.totalBulletsSpawned,
      grief_seeds_collected: st.griefSeedsCollected,
      ultimates_used: st.ultimatesUsed,
      purity_hp_end: st.player.purityHp,
      hope_mana_end: st.player.hopeMana,
      despair_corrupt_end: st.player.despairCorrupt,
      actions_sha256: sha256OfJson(actions),
      elapsed_sec: Number(elapsedSec.toFixed(3)),
    },
  };
}

async function main() {
  fs.mkdirSync(OUT_RUNS_DIR, { recursive: true });
  const core = await loadUpstreamCore();

  const configs = [];
  for (const seed of SEEDS) {
    configs.push({
      agent_id: "scripted_sweep_baseline",
      agent_tier: "baseline",
      seed,
      filename: `ext_js_mitakihara_shmup_baseline_seed${seed}.json`,
      runner: (adapter) => runBaseline(adapter, MAX_TICKS),
    });
    configs.push({
      agent_id: "beam_potential_tas",
      agent_tier: "tas",
      seed,
      filename: `ext_js_mitakihara_shmup_beam_potential_tas_seed${seed}.json`,
      runner: (adapter) => runBeamPotentialTas(adapter, core, { maxTicks: MAX_TICKS }),
    });
  }

  const results = [];

  for (const cfg of configs) {
    const adapter = createAdapter(core, {
      seed: cfg.seed,
      charId: "madoka",
      diffId: "standard",
      targetBossWave: TARGET_BOSS_WAVE,
      maxTicks: MAX_TICKS,
    });

    const t0 = performance.now();
    const { actions } = cfg.runner(adapter);
    const elapsedSec = (performance.now() - t0) / 1000;

    // Double-run determinism verification from recorded actions
    const verifier1 = createAdapter(core, {
      seed: cfg.seed,
      charId: "madoka",
      diffId: "standard",
      targetBossWave: TARGET_BOSS_WAVE,
      maxTicks: MAX_TICKS,
    });
    const verifier2 = createAdapter(core, {
      seed: cfg.seed,
      charId: "madoka",
      diffId: "standard",
      targetBossWave: TARGET_BOSS_WAVE,
      maxTicks: MAX_TICKS,
    });
    const r1 = verifier1.replay(actions);
    const r2 = verifier2.replay(actions);

    const hashMatch = r1.determinismHash === r2.determinismHash;
    if (!hashMatch) {
      throw new Error(`Determinism hash mismatch for ${cfg.filename}: ${r1.determinismHash} !== ${r2.determinismHash}`);
    }

    const sub = buildSubmission(cfg, r1, actions, hashMatch, elapsedSec);
    const outPath = path.join(OUT_RUNS_DIR, cfg.filename);
    fs.writeFileSync(outPath, JSON.stringify(sub, null, 2) + "\n", "utf-8");

    results.push({
      name: cfg.filename.replace(/\.json$/, ""),
      agent_id: cfg.agent_id,
      agent_tier: cfg.agent_tier,
      rng_seed: cfg.seed,
      replay_file: `submissions/runs/${cfg.filename}`,
      solved: sub.extra.solved,
      cleared: sub.extra.cleared,
      end_reason: sub.extra.end_reason,
      final_score: sub.final_score,
      frames_or_moves: sub.frames_or_moves,
      wave_reached: sub.extra.wave_reached,
      kills_total: sub.extra.kills_total,
      boss_reached: sub.extra.boss_reached,
      bosses_defeated: sub.extra.bosses_defeated,
      boss_hp_at_end: sub.extra.boss_hp_at_end,
      deaths: sub.extra.deaths,
      hits_taken: sub.extra.hits_taken,
      grazed_bullets: sub.extra.grazed_bullets,
      max_bullets_on_screen: sub.extra.max_bullets_on_screen,
      total_bullets_spawned: sub.extra.total_bullets_spawned,
      grief_seeds_collected: sub.extra.grief_seeds_collected,
      ultimates_used: sub.extra.ultimates_used,
      purity_hp_end: sub.extra.purity_hp_end,
      actions_sha256: sub.extra.actions_sha256,
      determinism_hash: sub.determinism_hash,
      verified_double_run: true,
      elapsed_sec: sub.extra.elapsed_sec,
    });

    console.log(
      `[${cfg.agent_id} seed=${cfg.seed}] score=${sub.final_score} ticks=${sub.frames_or_moves} wave=${sub.extra.wave_reached} clears=${sub.extra.bosses_defeated.length} deaths=${sub.extra.deaths} hits=${sub.extra.hits_taken} graze=${sub.extra.grazed_bullets} maxB=${sub.extra.max_bullets_on_screen} end=${sub.extra.end_reason} hash=${sub.determinism_hash.slice(0, 19)}... (${sub.extra.elapsed_sec}s)`
    );
  }

  const tas42 = results.find((r) => r.agent_id === "beam_potential_tas" && r.rng_seed === 42);
  const tas99 = results.find((r) => r.agent_id === "beam_potential_tas" && r.rng_seed === 99);
  const seedDivergence = Boolean(tas42 && tas99 && tas42.determinism_hash !== tas99.determinism_hash);

  const summary = {
    adapter_id: "ext_js_mitakihara_shmup",
    game_id: "ext_js_mitakihara_shmup",
    upstream_repo: UPSTREAM_REPO,
    commit_sha: UPSTREAM_COMMIT_SHA,
    upstream_license: UPSTREAM_LICENSE,
    character: "madoka",
    difficulty: "standard",
    target_boss_wave: TARGET_BOSS_WAVE,
    level_id: "wave5_charlotte_boss_clear_0death",
    tick_rate_hz: TICK_RATE_HZ,
    max_ticks_budget: MAX_TICKS,
    seed_divergence_verified: seedDivergence,
    generated_at: new Date().toISOString(),
    runs: results,
  };
  fs.writeFileSync(OUT_SUMMARY_PATH, JSON.stringify(summary, null, 2) + "\n", "utf-8");
  console.log(`seed_divergence_verified=${seedDivergence}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
