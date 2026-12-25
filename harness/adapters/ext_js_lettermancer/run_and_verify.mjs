#!/usr/bin/env node
/**
 * Deterministic CLI runner, TAS optimizer, and double-run SHA-256 verifier
 * for ext_js_lettermancer (masabinhok/lettermancer, commit 77462744).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  ACTS,
  ROOMS_PER_ACT,
  RULES_VERSION,
  RunMachine,
  STEP_MS,
  newRunConfig,
  runScore,
  verifyRun,
} from "./core/engine.mjs";
import { runBaseline, searchBestTas } from "./solvers/policies.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");
const RUNS_DIR = path.join(REPO_ROOT, "submissions", "runs");

const GAME_ID = "ext_js_lettermancer";
const COMMIT_SHA = "77462744";
const SEEDS = [42, 99];
const TICK_RATE_HZ = Math.round(1000 / STEP_MS); // 200 Hz (STEP_MS = 5)

function sha256Prefixed(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function canonicalSnapshot(machine, actions) {
  const r = machine.run;
  const t = r.totals;
  const score = runScore(r);
  const actionsJson = JSON.stringify(actions);
  const actionsSha = sha256Prefixed(actionsJson);
  const snap = {
    rules_version: RULES_VERSION,
    seed: r.seed,
    starter: r.starter,
    result: r.result,
    act: r.act,
    room: r.room,
    hp: r.hp,
    max_hp: r.maxHp,
    coins: r.coins,
    relics: r.relics,
    blessings: r.blessings,
    bosses: r.bosses,
    score,
    correct: t.correct,
    errors: t.errors,
    words: t.words,
    max_combo: t.maxCombo,
    peak_wpm: Math.round(t.peakWpm * 1000) / 1000,
    active_ms: t.activeMs,
    fights: t.fights,
    perfect_fights: t.perfectFights,
    actions_sha256: actionsSha,
  };
  return {
    snap,
    score,
    actionsSha,
    determinismHash: sha256Prefixed(JSON.stringify(snap)),
  };
}

function runAndDoubleVerify({ seed, agentId, agentTier, levelId, metricLabel, machine, searchMeta }) {
  const config = newRunConfig("apprentice", seed, {});
  const actions = machine.actions;

  // Double-run deterministic replay verification
  const r1 = RunMachine.replay(config, actions);
  const r2 = RunMachine.replay(config, actions);
  const s1 = canonicalSnapshot(r1, actions);
  const s2 = canonicalSnapshot(r2, actions);

  if (s1.determinismHash !== s2.determinismHash || s1.actionsSha !== s2.actionsSha) {
    throw new Error(`Determinism mismatch for ${agentId} seed=${seed}`);
  }

  // Upstream server anti-cheat replay verifier
  const verdict = verifyRun(config, actions);
  if (!verdict.ok) {
    throw new Error(`Upstream verifyRun failed for ${agentId} seed=${seed}: ${verdict.reason}`);
  }

  const r = r1.run;
  const t = r.totals;
  const solved = r.result === "won";
  const acc = t.correct + t.errors > 0 ? t.correct / (t.correct + t.errors) : 0;

  const payload = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: s1.score,
    frames_or_moves: actions.length,
    metric_label: metricLabel,
    higher_is_better: true,
    determinism_hash: s1.determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: [
      `result=${r.result}`,
      `act=${r.act}/${ACTS}`,
      `room=${r.room}/${ROOMS_PER_ACT}`,
      `score=${s1.score}`,
      `active_ms=${t.activeMs}`,
      `words=${t.words}`,
      `errors=${t.errors}`,
      `acc=${(acc * 100).toFixed(2)}%`,
      `max_combo=${t.maxCombo}`,
      `peak_wpm=${t.peakWpm.toFixed(1)}`,
      `perfect_fights=${t.perfectFights}/${t.fights}`,
      `verify_run=ok`,
    ].join(", "),
    extra: {
      agent_tier: agentTier,
      solved,
      result: r.result,
      rules_version: RULES_VERSION,
      step_ms: STEP_MS,
      starter: r.starter,
      act: r.act,
      acts_total: ACTS,
      room: r.room,
      rooms_per_act: ROOMS_PER_ACT,
      hp: r.hp,
      max_hp: r.maxHp,
      coins: r.coins,
      relics: r.relics,
      blessings: r.blessings,
      bosses: r.bosses,
      active_ms: t.activeMs,
      words: t.words,
      correct: t.correct,
      errors: t.errors,
      accuracy: Math.round(acc * 100000) / 100000,
      max_combo: t.maxCombo,
      peak_wpm: Math.round(t.peakWpm * 100) / 100,
      fights: t.fights,
      perfect_fights: t.perfectFights,
      actions_count: actions.length,
      actions_sha256: s1.actionsSha,
      upstream_verify_ok: verdict.ok,
      upstream_verify_score: verdict.score,
      search: searchMeta,
    },
  };

  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const outName = `${GAME_ID}_${agentId}_seed${seed}.json`;
  const outPath = path.join(RUNS_DIR, outName);
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + "\n", "utf8");

  return {
    file: outName,
    path: outPath,
    seed,
    agent_id: agentId,
    agent_tier: agentTier,
    solved,
    result: r.result,
    score: s1.score,
    active_ms: t.activeMs,
    words: t.words,
    errors: t.errors,
    accuracy: Math.round(acc * 10000) / 100,
    max_combo: t.maxCombo,
    peak_wpm: Math.round(t.peakWpm * 100) / 100,
    fights: t.fights,
    perfect_fights: t.perfectFights,
    actions_count: actions.length,
    determinism_hash: s1.determinismHash,
    actions_sha256: s1.actionsSha,
    upstream_verify_ok: verdict.ok,
    search: searchMeta,
  };
}

function main() {
  const results = [];
  const tStart = performance.now();

  for (const seed of SEEDS) {
    const config = newRunConfig("apprentice", seed, {});

    // 1. Baseline (upstream sim.ts-style 75 WPM, 96% accuracy, reactMs=350)
    const t0 = performance.now();
    const baseMachine = runBaseline(config);
    const baseElapsed = Math.round((performance.now() - t0)) / 1000;
    const baseRes = runAndDoubleVerify({
      seed,
      agentId: "baseline_sim75",
      agentTier: "baseline",
      levelId: "standard_3acts_apprentice",
      metricLabel: "Run Score (higher is better; target 3-act clear, verifyRun ok)",
      machine: baseMachine,
      searchMeta: { method: "upstream_playRun", wpm: 75, accuracy: 0.96, react_ms: 350, elapsed_sec: baseElapsed },
    });
    results.push(baseRes);

    // 2. TAS Speed (0-error ~249.5 WPM legal cadence, damage-heavy draft/route search for min active_ms)
    const t1 = performance.now();
    const speedSearch = searchBestTas(config, "speed", 48);
    const speedElapsed = Math.round((performance.now() - t1)) / 1000;
    const speedRes = runAndDoubleVerify({
      seed,
      agentId: "tas_speed",
      agentTier: "tas",
      levelId: "standard_3acts_apprentice",
      metricLabel: "Run Score (higher is better; speed-optimized 3-act clear, verifyRun ok)",
      machine: speedSearch.machine,
      searchMeta: {
        method: "grid_plus_jitter_speed",
        candidates_evaluated: speedSearch.evaluated,
        elapsed_sec: speedElapsed,
        best_params: {
          target_mode: speedSearch.params.targetMode,
          install_strategy: speedSearch.params.installStrategy,
          offer_mode: speedSearch.params.offerMode,
          door_profile: speedSearch.params.doorWeights.name,
          shop_mode: speedSearch.params.shopMode,
          event_mode: speedSearch.params.eventMode,
          reroll_mode: speedSearch.params.rerollMode,
          jitter: speedSearch.params.doorWeights.jitter,
        },
      },
    });
    results.push(speedRes);

    // 3. TAS Max Score (0-error ~249.5 WPM legal cadence, draft/install/route search for max runScore)
    const t2 = performance.now();
    const scoreSearch = searchBestTas(config, "score", 64);
    const scoreElapsed = Math.round((performance.now() - t2)) / 1000;
    const scoreRes = runAndDoubleVerify({
      seed,
      agentId: "tas_max_score",
      agentTier: "tas",
      levelId: "standard_3acts_apprentice",
      metricLabel: "Run Score (higher is better; score-optimized 3-act clear, verifyRun ok)",
      machine: scoreSearch.machine,
      searchMeta: {
        method: "grid_plus_jitter_score",
        candidates_evaluated: scoreSearch.evaluated,
        elapsed_sec: scoreElapsed,
        best_params: {
          target_mode: scoreSearch.params.targetMode,
          install_strategy: scoreSearch.params.installStrategy,
          offer_mode: scoreSearch.params.offerMode,
          door_profile: scoreSearch.params.doorWeights.name,
          shop_mode: scoreSearch.params.shopMode,
          event_mode: scoreSearch.params.eventMode,
          reroll_mode: scoreSearch.params.rerollMode,
          jitter: scoreSearch.params.doorWeights.jitter,
        },
      },
    });
    results.push(scoreRes);
  }

  const totalElapsedSec = Math.round((performance.now() - tStart)) / 1000;
  const summary = {
    game_id: GAME_ID,
    upstream_repo: "https://github.com/masabinhok/lettermancer",
    commit_sha: COMMIT_SHA,
    license: "MIT",
    rules_version: RULES_VERSION,
    step_ms: STEP_MS,
    tick_rate_hz: TICK_RATE_HZ,
    seeds: SEEDS,
    total_runs: results.length,
    total_cleared: results.filter((r) => r.solved).length,
    all_upstream_verified: results.every((r) => r.upstream_verify_ok),
    total_elapsed_sec: totalElapsedSec,
    runs: results,
  };

  fs.writeFileSync(path.join(__dirname, "summary.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");
  console.log(JSON.stringify(summary, null, 2));
}

main();
