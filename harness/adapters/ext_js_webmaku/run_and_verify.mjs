import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  UPSTREAM_REPO,
  COMMIT_SHA,
  UPSTREAM_LICENSE,
  STAGE_ID,
  LEVEL_ID,
  TICK_RATE_HZ,
  MAX_TICKS,
  runEpisode,
} from "./adapter.mjs";
import {
  createIdleShootPolicy,
  createScriptedSweepPolicy,
  createTasSolver,
} from "./solver.mjs";

const OUT_DIR = "/tmp/open-tas-ext-webmaku/runs";
mkdirSync(OUT_DIR, { recursive: true });

function buildReplayDoc(agentId, agentTier, res, verifiedDoubleRun, notes, solverConfig) {
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: 0,
    tick_rate_hz: TICK_RATE_HZ,
    actions: res.actions,
    final_score: res.final_score,
    frames_or_moves: res.frames_or_moves,
    metric_label: "score",
    higher_is_better: true,
    determinism_hash: res.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: verifiedDoubleRun,
    notes,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
      stage: STAGE_ID,
      agent_tier: agentTier,
      solver_config: solverConfig,
      solved: res.solved,
      victory: res.victory,
      outcome: res.outcome,
      deaths: res.deaths,
      graze: res.graze,
      boss_killed: res.boss_killed,
      boss_hp_at_end: res.boss_hp_at_end,
      max_bullets_on_screen: res.max_bullets_on_screen,
      enemy_bullets_end: res.enemy_bullets_end,
      player_x_end: res.player_x_end,
      player_y_end: res.player_y_end,
      upstream_matched: res.upstream_matched,
      upstream_hud: res.upstream_hud,
      actions_sha256: res.actions_sha256,
    },
  };
}

function replayActions(actions) {
  let idx = 0;
  return () => actions[idx++] ?? 0;
}

const EXPERIMENTS = [
  {
    name: "baseline_idle_shoot",
    agentId: "baseline_idle_shoot",
    tier: "baseline",
    notes: "Baseline holding KeyZ (shoot) with no movement.",
    config: { policy: "idle_shoot" },
    makePolicy: () => createIdleShootPolicy(),
  },
  {
    name: "baseline_sweep_shoot",
    agentId: "baseline_sweep_shoot",
    tier: "baseline",
    notes: "Baseline alternating Left/Right every 70 ticks while shooting.",
    config: { policy: "scripted_sweep_shoot", period: 70 },
    makePolicy: () => createScriptedSweepPolicy(),
  },
  {
    name: "rolling_beam_clear",
    agentId: "rolling_beam_potfield_tas",
    tier: "tas",
    notes: "Rolling-horizon beam search + potential-field bullet-dodging TAS targeting 0-death 6-phase clear.",
    config: {
      horizon: 10,
      beamWidth: 14,
      shootAlways: true,
      useFocus: true,
      alignWeightX: 0.45,
      alignWeightY: 0.14,
      targetY: 640,
      potWeight: 26.0,
      grazeWeight: 6.0,
      grazeMagnet: 0.0,
      damageWeight: 0.6,
      scoreWeight: 2.0,
      safePad: 24,
      dangerPad: 68,
    },
    makePolicy: (cfg) => createTasSolver(cfg),
  },
  {
    name: "rolling_beam_graze",
    agentId: "rolling_beam_graze_tas",
    tier: "tas",
    notes: "Rolling-horizon beam search + potential-field TAS with graze-magnet reward targeting 0-death high-graze clear.",
    config: {
      horizon: 10,
      beamWidth: 14,
      shootAlways: true,
      useFocus: true,
      alignWeightX: 0.30,
      alignWeightY: 0.10,
      targetY: 600,
      potWeight: 24.0,
      grazeWeight: 18.0,
      grazeMagnet: 14.0,
      damageWeight: 0.4,
      scoreWeight: 2.5,
      safePad: 18,
      dangerPad: 60,
    },
    makePolicy: (cfg) => createTasSolver(cfg),
  },
];

const results = [];

for (const exp of EXPERIMENTS) {
  const t0 = Date.now();
  const r1 = runEpisode(exp.makePolicy(exp.config), { maxTicks: MAX_TICKS, verifyAgainstUpstream: true });
  const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(3));

  // Double-run determinism check by replaying exact action trace
  const r2 = runEpisode(replayActions(r1.actions), { maxTicks: r1.frames_or_moves, verifyAgainstUpstream: true });
  const verifiedDoubleRun =
    r1.determinism_hash === r2.determinism_hash &&
    r1.actions_sha256 === r2.actions_sha256 &&
    r1.upstream_matched === true &&
    r2.upstream_matched === true;

  const fname = `ext_js_webmaku_${exp.name}.json`;
  const doc = buildReplayDoc(exp.agentId, exp.tier, r1, verifiedDoubleRun, exp.notes, exp.config);
  writeFileSync(path.join(OUT_DIR, fname), JSON.stringify(doc));

  const row = {
    name: exp.name,
    replay_file: `submissions/runs/${fname}`,
    agent_id: exp.agentId,
    agent_tier: exp.tier,
    outcome: r1.outcome,
    solved: r1.solved,
    deaths: r1.deaths,
    ticks: r1.frames_or_moves,
    final_score: r1.final_score,
    graze: r1.graze,
    boss_killed: r1.boss_killed,
    max_bullets_on_screen: r1.max_bullets_on_screen,
    upstream_matched: r1.upstream_matched,
    verified_double_run: verifiedDoubleRun,
    actions_sha256: r1.actions_sha256,
    determinism_hash: r1.determinism_hash,
    elapsed_sec: elapsedSec,
  };
  results.push(row);
  console.log(JSON.stringify(row));
}

const summary = {
  adapter_id: GAME_ID,
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  upstream_license: UPSTREAM_LICENSE,
  stage: STAGE_ID,
  level_id: LEVEL_ID,
  tick_rate_hz: TICK_RATE_HZ,
  max_ticks_budget: MAX_TICKS,
  generated_at: new Date().toISOString(),
  runs: results,
};
writeFileSync("/tmp/open-tas-ext-webmaku/summary.json", JSON.stringify(summary, null, 2));
console.log("ALL_DONE");
