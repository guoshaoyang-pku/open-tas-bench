import crypto from "node:crypto";
import { STEP } from "./upstream/src/physics/bodies.ts";
import { ROPE_CUT_LEVELS } from "./upstream/src/rope-cut.levels.ts";
import {
  cutLink,
  newRopeGame,
  ropeNumbers,
  stepRopeGame,
} from "./upstream/src/rope-cut.ts";
import { PIN_RESCUE_LEVELS } from "./upstream/src/pin-rescue.levels.ts";
import {
  isMoving as pinIsMoving,
  newPinGame,
  pinNumbers,
  playPulls,
  PULL_TICKS,
  pullPin,
  stepPinGame,
} from "./upstream/src/pin-rescue.ts";

export const GAME_ID = "ext_js_karakuri";
export const UPSTREAM_REPO = "johnmorrisdotca/karakuri";
export const UPSTREAM_COMMIT_FULL = "be2671728b5e6df05ecdb7818bbe85dd070dee18";
export const UPSTREAM_COMMIT = UPSTREAM_COMMIT_FULL.slice(0, 10);
export const UPSTREAM_LICENSE = "MIT";
export const TICK_RATE_HZ = Math.round(1 / STEP); // 60 Hz
export const METRIC_LABEL =
  "Simulation ticks to clear at 60 Hz fixed timestep (lower is better; exact frame timing & action sequence)";

export const SCENARIOS = [
  { level_id: "rope_cut_l2", kind: "rope_cut", index: 1, label: "Rope Cut L2 (2 ropes, swing into basket)" },
  { level_id: "rope_cut_l3", kind: "rope_cut", index: 2, label: "Rope Cut L3 (3 ropes + wall, swing behind wall)" },
  { level_id: "rope_cut_l4", kind: "rope_cut", index: 3, label: "Rope Cut L4 (2 ropes, swing onto ledge button)" },
  { level_id: "rope_cut_l5", kind: "rope_cut", index: 4, label: "Rope Cut L5 (3 ropes + wall, high button)" },
  { level_id: "pin_rescue_l2", kind: "pin_rescue", index: 1, label: "Pin Rescue L2 (water crust over lava floor)" },
  { level_id: "pin_rescue_l3", kind: "pin_rescue", index: 2, label: "Pin Rescue L3 (gold rescue + water/lava crust)" },
  { level_id: "pin_rescue_l4", kind: "pin_rescue", index: 3, label: "Pin Rescue L4 (two-step shaft, 4 pins)" },
  { level_id: "pin_rescue_l5", kind: "pin_rescue", index: 4, label: "Pin Rescue L5 (angled ramp + lava pit, 4 pins)" },
];

export function sha256Hex(input) {
  return "sha256:" + crypto.createHash("sha256").update(input).digest("hex");
}

function quantizeNums(nums) {
  return nums.map((n) => (Number.isFinite(n) ? Number(n.toFixed(6)) : String(n)));
}

export function simulateRopeCut(levelIndex, plan, maxTicks = 1500) {
  const level = ROPE_CUT_LEVELS[levelIndex];
  const game = newRopeGame(level);
  const sorted = [...plan].sort((a, b) => a.at - b.at || a.rope - b.rope || a.link - b.link);
  let next = 0;
  const executed = [];

  for (let t = 0; t < maxTicks && game.status === "playing"; t += 1) {
    while (next < sorted.length && sorted[next].at <= game.tick) {
      const c = sorted[next];
      if (cutLink(game, c.rope, c.link)) {
        executed.push({ at: game.tick, rope: c.rope, link: c.link });
      }
      next += 1;
    }
    stepRopeGame(game);
  }

  const actions = executed.map((c) => `tick=${c.at} cut rope=${c.rope} link=${c.link}`);
  const load = game.rig.nodes[game.load];
  const stateVec = quantizeNums(ropeNumbers(game));
  const statePayload = JSON.stringify({
    kind: "rope_cut",
    status: game.status,
    tick: game.tick,
    load: [Number(load.x.toFixed(6)), Number(load.y.toFixed(6))],
    stateVec,
  });
  const actions_sha256 = sha256Hex(JSON.stringify(actions));
  const state_sha256 = sha256Hex(statePayload);
  const determinism_hash = sha256Hex(
    JSON.stringify({
      game_id: GAME_ID,
      commit: UPSTREAM_COMMIT,
      levelIndex,
      actions_sha256,
      state_sha256,
      status: game.status,
      tick: game.tick,
    }),
  );

  return {
    solved: game.status === "won",
    status: game.status,
    ticks: game.tick,
    sim_ms: Number(((game.tick * 1000) / TICK_RATE_HZ).toFixed(3)),
    actions,
    executed,
    final_pos: { x: Number(load.x.toFixed(4)), y: Number(load.y.toFixed(4)) },
    actions_sha256,
    state_sha256,
    determinism_hash,
  };
}

export function simulatePinRescueSequential(levelIndex, order, maxTicksPerPull = 900) {
  const level = PIN_RESCUE_LEVELS[levelIndex];
  const game = newPinGame(level);
  const executed = [];

  for (const index of order) {
    if (pullPin(game, index)) {
      executed.push({ at: game.tick, pin: index });
    }
    for (let i = 0; i < maxTicksPerPull && game.status === "playing"; i += 1) {
      stepPinGame(game);
      if (i > PULL_TICKS + 4 && !pinIsMoving(game)) break;
    }
    if (game.status !== "playing") break;
  }
  for (let i = 0; i < 240 && game.status === "playing"; i += 1) {
    stepPinGame(game);
    if (i > 30 && !pinIsMoving(game)) break;
  }

  return finalizePinRescue(game, levelIndex, executed);
}

export function simulatePinRescueTimed(levelIndex, plan, maxTicks = 1200) {
  const level = PIN_RESCUE_LEVELS[levelIndex];
  const game = newPinGame(level);
  const sorted = [...plan].sort((a, b) => a.at - b.at || a.pin - b.pin);
  let next = 0;
  const executed = [];

  for (let t = 0; t < maxTicks && game.status === "playing"; t += 1) {
    while (next < sorted.length && sorted[next].at <= game.tick) {
      const p = sorted[next];
      if (pullPin(game, p.pin)) {
        executed.push({ at: game.tick, pin: p.pin });
      }
      next += 1;
    }
    stepPinGame(game);
  }

  return finalizePinRescue(game, levelIndex, executed);
}

function finalizePinRescue(game, levelIndex, executed) {
  const actions = executed.map((p) => `tick=${p.at} pull pin=${p.pin}`);
  const stateVec = quantizeNums(pinNumbers(game));
  const statePayload = JSON.stringify({
    kind: "pin_rescue",
    status: game.status,
    loss: game.loss,
    tick: game.tick,
    hero: [Number(game.hero.x.toFixed(6)), Number(game.hero.y.toFixed(6))],
    gold: game.gold ? [Number(game.gold.x.toFixed(6)), Number(game.gold.y.toFixed(6))] : null,
    stateVec,
  });
  const actions_sha256 = sha256Hex(JSON.stringify(actions));
  const state_sha256 = sha256Hex(statePayload);
  const determinism_hash = sha256Hex(
    JSON.stringify({
      game_id: GAME_ID,
      commit: UPSTREAM_COMMIT,
      levelIndex,
      actions_sha256,
      state_sha256,
      status: game.status,
      tick: game.tick,
    }),
  );

  return {
    solved: game.status === "won",
    status: game.status,
    loss: game.loss ?? null,
    ticks: game.tick,
    sim_ms: Number(((game.tick * 1000) / TICK_RATE_HZ).toFixed(3)),
    actions,
    executed,
    final_pos: {
      x: Number(game.hero.x.toFixed(4)),
      y: Number(game.hero.y.toFixed(4)),
    },
    gold_pos: game.gold
      ? { x: Number(game.gold.x.toFixed(4)), y: Number(game.gold.y.toFixed(4)) }
      : null,
    actions_sha256,
    state_sha256,
    determinism_hash,
  };
}

export function buildReplayRecord({ scenario, agentId, agentTier, run1, run2, evals, extraMeta = {} }) {
  const doubleMatch =
    run1.determinism_hash === run2.determinism_hash &&
    run1.actions_sha256 === run2.actions_sha256 &&
    run1.state_sha256 === run2.state_sha256 &&
    run1.ticks === run2.ticks &&
    run1.solved === run2.solved;

  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: UPSTREAM_COMMIT,
    level_id: scenario.level_id,
    rng_seed: 0,
    tick_rate_hz: TICK_RATE_HZ,
    actions: run1.actions,
    final_score: run1.ticks,
    frames_or_moves: run1.ticks,
    solved: run1.solved,
    metric_label: METRIC_LABEL,
    higher_is_better: false,
    determinism_hash: run1.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: doubleMatch,
    notes: `level=${scenario.level_id} (${scenario.label}), agent=${agentId}, solved=${run1.solved}, ticks=${run1.ticks}, sim_ms=${run1.sim_ms}, actions=${run1.actions.length}, evals=${evals}`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_commit: UPSTREAM_COMMIT,
      upstream_commit_full: UPSTREAM_COMMIT_FULL,
      upstream_license: UPSTREAM_LICENSE,
      subgame: scenario.kind,
      level_index: scenario.index,
      level_label: scenario.label,
      solved: run1.solved,
      status: run1.status,
      loss_reason: run1.loss ?? null,
      total_ticks: run1.ticks,
      total_sim_ms: run1.sim_ms,
      action_count: run1.actions.length,
      final_pos: run1.final_pos,
      ...(run1.gold_pos ? { gold_pos: run1.gold_pos } : {}),
      agent_tier: agentTier,
      evals,
      actions_sha256: run1.actions_sha256,
      state_sha256: run1.state_sha256,
      determinism_hash: run1.determinism_hash,
      double_run_match: doubleMatch,
      rng_used: false,
      rng_impl: "none (pure deterministic fixed-step physics)",
      ...extraMeta,
    },
  };
}
