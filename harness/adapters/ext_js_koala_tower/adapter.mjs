#!/usr/bin/env node
/**
 * Deterministic Node CLI harness & replay verifier for Shik3i/KoalaTower (flatland-td).
 * Commit: 08d85d2793e939370e3f2fa036f16a4a833adf4d (MIT)
 *
 * Drives GameEngine headlessly at fixed 60 Hz (GAME_CONFIG.VERIFIED_STEP_SECONDS)
 * with explicit seeded PRNG (runRng.ts). Zero modifications to game rules.
 *
 * Note: upstream verifiedMode disables buyBattleUpgrade() for ranked no-upgrade
 * challenges; here verifiedMode=false is used so in-run battle upgrades can be
 * purchased deterministically while keeping runSeed, fixed 1/60s step, and fixed
 * 800x800 viewport identical across runs. Cosmetic particles/shake are disabled
 * so Math.random() is never invoked.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  GameEngine,
  GAME_CONFIG,
  BATTLE_UPGRADE_DEFS,
  getBattleUpgradeCost,
} from "./core/koala_core.mjs";

export const GAME_ID = "ext_js_koala_tower";
export const COMMIT_SHA = "08d85d2793e939370e3f2fa036f16a4a833adf4d";
export const LEVEL_ID = "tier1_front1_fresh";
export const TICK_RATE_HZ = 60;
export const DT = GAME_CONFIG.VERIFIED_STEP_SECONDS;
export const STARTER_UPGRADES = BATTLE_UPGRADE_DEFS
  .filter((d) => !d.requiredBlueprint)
  .map((d) => d.id);

export const DEFAULT_MAX_TICKS = 60 * 1200; // 20 simulated minutes cap

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

export function hashActions(actions) {
  return sha256Hex(JSON.stringify(actions));
}

export function createHeadlessEngine(seed) {
  const engine = new GameEngine();
  engine.startRun({}, {}, {}, 0, [], 1, null, {}, "classic", "void", seed >>> 0, false);
  // Fixed viewport matching verifiedMode
  engine.state.viewWidth = GAME_CONFIG.VIEW_WIDTH;
  engine.state.viewHeight = GAME_CONFIG.VIEW_HEIGHT;
  engine.state.tower.position.x = GAME_CONFIG.VIEW_WIDTH / 2;
  engine.state.tower.position.y = GAME_CONFIG.VIEW_HEIGHT / 2;
  // Disable cosmetic-only effects so Math.random() in addParticles is never called
  engine.state.settings.particles = false;
  engine.state.settings.screenShake = false;
  engine.state.settings.reducedMotion = true;
  return engine;
}

export function snapshotState(state, ticks, rejectedCommands) {
  const levels = {};
  for (const id of STARTER_UPGRADES) {
    levels[id] = state.battleUpgrades[id] ?? 0;
  }
  const waveReached = state.wave.currentWave;
  const wavesCleared = state.gameOver ? Math.max(0, waveReached - 1) : waveReached;
  const finalScore = wavesCleared * 10000 + state.killCount;
  return {
    ticks,
    sim_seconds: Number((ticks * DT).toFixed(6)),
    wave_reached: waveReached,
    waves_cleared: wavesCleared,
    kills: state.killCount,
    bosses_defeated: state.bossesDefeated,
    coins: state.coins,
    cash: Number(state.cash.toFixed(4)),
    hp_remaining: Number(state.tower.hp.toFixed(4)),
    max_hp: Number(state.tower.maxHp.toFixed(4)),
    tower_damage_taken: Number(state.towerDamageTaken.toFixed(4)),
    first_tower_damage_wave: state.firstTowerDamageWave,
    total_damage_dealt: Number(state.totalDamageDealt.toFixed(4)),
    energy_spent: Number(state.energySpentThisRun.toFixed(4)),
    crits_dealt: state.critsDealt,
    game_over: state.gameOver,
    rng_calls: state.rngState?.calls ?? 0,
    rng_final_state: state.rngState?.state ?? 0,
    final_levels: levels,
    rejected_commands: rejectedCommands,
    final_score: finalScore,
  };
}

/**
 * Replays a recorded action list deterministically.
 * Each action has the form: { t: <tick>, cmd: { type: "buyBattleUpgrade", id: "<UpgradeId>" } }
 */
export function replayActions(seed, actions, maxTicks = DEFAULT_MAX_TICKS) {
  const engine = createHeadlessEngine(seed);
  let idx = 0;
  let ticks = 0;
  let rejected = 0;
  const sorted = actions;

  while (!engine.state.gameOver && ticks < maxTicks) {
    while (idx < sorted.length && sorted[idx].t === ticks) {
      const cmd = sorted[idx].cmd;
      if (cmd && cmd.type === "buyBattleUpgrade" && STARTER_UPGRADES.includes(cmd.id)) {
        const ok = engine.buyBattleUpgrade(cmd.id);
        if (!ok) rejected++;
      } else {
        rejected++;
      }
      idx++;
    }
    engine.update(DT);
    ticks++;
  }
  const snap = snapshotState(engine.state, ticks, rejected);
  const actionsSha = hashActions(actions);
  const detHash = sha256Hex(
    JSON.stringify({
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: LEVEL_ID,
      rng_seed: seed,
      actions_sha256: actionsSha,
      snap,
    })
  );
  return {
    snap,
    actions_sha256: actionsSha,
    determinism_hash: detHash,
  };
}

export function verifyDoubleRun(seed, actions, maxTicks = DEFAULT_MAX_TICKS) {
  const r1 = replayActions(seed, actions, maxTicks);
  const r2 = replayActions(seed, actions, maxTicks);
  const match =
    r1.determinism_hash === r2.determinism_hash &&
    r1.actions_sha256 === r2.actions_sha256;
  return {
    verified_double_run: match,
    ...r1,
    run2_determinism_hash: r2.determinism_hash,
    run2_actions_sha256: r2.actions_sha256,
  };
}

export function buildReplayJson({
  seed,
  actions,
  agentId,
  solver,
  verify,
  notes = "",
  extra = {},
}) {
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: verify.snap.final_score,
    frames_or_moves: verify.snap.ticks,
    metric_label: "wave_score (waves_cleared*10000 + kills)",
    higher_is_better: true,
    determinism_hash: verify.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: verify.verified_double_run,
    notes,
    extra: {
      solver,
      actions_sha256: verify.actions_sha256,
      action_count: actions.length,
      ...verify.snap,
      ...extra,
    },
  };
}

/**
 * CLI mode: node adapter.mjs --verify <replay.json>
 */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === "--verify" && args[1]) {
    const data = JSON.parse(fs.readFileSync(args[1], "utf8"));
    const res = verifyDoubleRun(data.rng_seed, data.actions);
    const matchesRecorded =
      res.determinism_hash === data.determinism_hash &&
      res.actions_sha256 === data.extra?.actions_sha256;
    console.log(
      JSON.stringify(
        {
          file: path.basename(args[1]),
          seed: data.rng_seed,
          verified_double_run: res.verified_double_run,
          matches_recorded: matchesRecorded,
          waves_cleared: res.snap.waves_cleared,
          wave_reached: res.snap.wave_reached,
          kills: res.snap.kills,
          coins: res.snap.coins,
          final_score: res.snap.final_score,
          rejected_commands: res.snap.rejected_commands,
          determinism_hash: res.determinism_hash,
          actions_sha256: res.actions_sha256,
        },
        null,
        2
      )
    );
    process.exit(res.verified_double_run && matchesRecorded ? 0 : 1);
  } else {
    console.error("Usage: node adapter.mjs --verify <replay.json>");
    process.exit(2);
  }
}

export { getBattleUpgradeCost };
