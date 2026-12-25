import crypto from "node:crypto";
import {
  DEFAULT_CONFIG,
  Sim,
  replayRun,
  validateInputCadence,
} from "./core_bundle.mjs";

export const GAME_ID = "ext_js_flappy_remix";
export const UPSTREAM_REPO = "Horsti95/Flappy-Remix";
export const COMMIT_SHA = "4df97bd27f322a596cf70ce6e1d2561ed233729d";
export const DEFAULT_TARGET_PIPES = 100;
export const DEFAULT_MAX_TICKS = 18000;

export { DEFAULT_CONFIG, Sim, replayRun, validateInputCadence };

export function sha256Hex(payload) {
  return "sha256:" + crypto.createHash("sha256").update(payload).digest("hex");
}

export function normalizeActions(actions) {
  return actions
    .map((ev) => ({ tick: Number(ev.tick) | 0, action: "flap" }))
    .sort((a, b) => a.tick - b.tick);
}

export function computeMinClearance(sim) {
  const r = sim.cfg.birdRadius;
  let minMargin = Math.min(sim.birdY - r, sim.cfg.worldHeight - (sim.birdY + r));
  for (const p of sim.pipes) {
    if (p.x + sim.cfg.pipeWidth < sim.cfg.birdX - r) continue;
    if (p.x > sim.cfg.birdX + r) break;
    const topGapMargin = sim.birdY - r - p.gapY;
    const botGapMargin = p.gapY + p.gapH - (sim.birdY + r);
    const gapMargin = Math.min(topGapMargin, botGapMargin);
    if (gapMargin < minMargin) minMargin = gapMargin;
  }
  return minMargin;
}

export function getNextPipe(sim) {
  for (const p of sim.pipes) {
    if (!p.passed && p.x + sim.cfg.pipeWidth >= sim.cfg.birdX - sim.cfg.birdRadius) {
      return p;
    }
  }
  return null;
}

export function replayEpisode(seed, rawActions, opts = {}) {
  const cfg = opts.cfg ?? DEFAULT_CONFIG;
  const targetPipes = opts.targetPipes ?? DEFAULT_TARGET_PIPES;
  const maxTicks = opts.maxTicks ?? DEFAULT_MAX_TICKS;
  const actions = normalizeActions(rawActions);

  const sim = new Sim(seed, cfg);
  sim.queueInputs(actions);

  const passTicks = [];
  let lastScore = 0;
  let minClearance = Infinity;

  while (sim.alive && sim.tick < maxTicks && sim.score < targetPipes) {
    sim.step();
    if (sim.alive) {
      const m = computeMinClearance(sim);
      if (m < minClearance) minClearance = m;
    }
    while (lastScore < sim.score) {
      lastScore++;
      passTicks.push(sim.tick);
    }
  }

  // Cross-check against upstream replayRun when not capped by targetPipes or using exact tick horizon
  const checkHorizon = sim.alive && sim.score >= targetPipes ? sim.tick : maxTicks;
  const upstreamCheck = replayRun(seed, actions, cfg, checkHorizon);
  const upstreamMatch =
    upstreamCheck.score === sim.score &&
    upstreamCheck.alive === sim.alive &&
    upstreamCheck.ticks === sim.tick &&
    upstreamCheck.dieTick === sim.dieTick;

  const actionsSha = sha256Hex(JSON.stringify(actions));
  const statePayload = JSON.stringify({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    seed: seed >>> 0,
    target_pipes: targetPipes,
    max_ticks: maxTicks,
    score: sim.score,
    alive: sim.alive,
    tick: sim.tick,
    die_tick: sim.dieTick,
    death_cause: sim.deathCause,
    bird_y_bits: sim.birdY.toFixed(12),
    bird_vy_bits: sim.birdVY.toFixed(12),
    pass_ticks: passTicks,
    flaps: actions.length,
    actions_sha256: actionsSha,
  });
  const determinismHash = sha256Hex(statePayload);
  const cadenceValid = validateInputCadence(actions, cfg.tickHz, 50, 8);

  return {
    seed: seed >>> 0,
    score: sim.score,
    pipes_cleared: sim.score,
    target_pipes: targetPipes,
    cleared_target: sim.alive && sim.score >= targetPipes,
    alive: sim.alive,
    deaths: sim.alive ? 0 : 1,
    death_cause: sim.deathCause,
    die_tick: sim.dieTick,
    ticks: sim.tick,
    flaps: actions.length,
    min_clearance_px: Number.isFinite(minClearance) ? Number(minClearance.toFixed(4)) : 0,
    cadence_valid: cadenceValid,
    upstream_replay_match: upstreamMatch,
    actions_sha256: actionsSha,
    determinism_hash: determinismHash,
    pass_ticks: passTicks,
    actions,
  };
}
