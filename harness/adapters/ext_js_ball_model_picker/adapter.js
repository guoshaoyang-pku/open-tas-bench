'use strict';

const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const UPSTREAM_CHECKOUT =
  process.env.BALL_MODEL_PICKER_DIR || '/tmp/open-tas-ext-ball-model-picker';
const PHYSICS_MODULE_PATH = path.join(UPSTREAM_CHECKOUT, 'src', 'pinball-physics.js');

const COMMIT_SHA = '0ed121fa1a1839b3fa6e80025d1208088861247a';
const TICK_RATE_HZ = 240;
const FIXED_STEP = 1 / TICK_RATE_HZ;
const MAX_TICKS = 1440; // 6.0s hard safety cap at 240 Hz (upstream maxPlayTime=3.5s + capture<=0.9s)

// Canonical board geometry matching upstream src/ball-model-picker.js & tests/pinball-physics.test.js
const BOARD_WIDTH = 378;
const BOARD_HEIGHT = 170;
const POCKET_TOP = 131;
const PEG_RADIUS = 4.5;
const STOP_LABELS = Object.freeze([
  'Auto',
  'Light',
  'Medium',
  'High',
  'Extra High',
  'Ultra',
]);

// Adapter-synthesized virtual controls & scoring (DISCLOSED: upstream has NO flippers or score counter)
const VIRTUAL_NUDGE_CONFIG = Object.freeze({
  action_space: [-1, 0, 1], // -1 = left nudge, 0 = noop, 1 = right nudge
  impulse_dvx: 12,          // bounded px/s added per accepted nudge
  cooldown_ticks: 20,       // 20 ticks = 83.33 ms minimum spacing
  max_nudges: 12,           // bounded total nudges per episode
  active_mode: 'play',      // ignored once ball enters 'pocket' capture
});

const VIRTUAL_SCORE_CONFIG = Object.freeze({
  points_per_peg_impact: 10,
  points_per_unique_peg: 25,
  pocket_bonus: Object.freeze([10, 20, 40, 80, 150, 300]), // Auto..Ultra
});

function makePegs(width = BOARD_WIDTH, pocketTop = POCKET_TOP) {
  const pegs = [];
  [5, 6, 5, 6, 5].forEach((count, row) => {
    const positions =
      count === 5
        ? [1, 2, 3, 4, 5].map((value) => value / 6)
        : [1, 3, 5, 7, 9, 11].map((value) => value / 12);
    positions.forEach((position) => {
      pegs.push({
        x: position * width,
        y: (0.1 + row * 0.18) * pocketTop,
        radius: PEG_RADIUS,
      });
    });
  });
  return pegs;
}

function makeSeededRandom(seed) {
  let state = (Number(seed) >>> 0) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

let cachedUpstream = null;

async function loadUpstream() {
  if (cachedUpstream) return cachedUpstream;
  if (!fs.existsSync(PHYSICS_MODULE_PATH)) {
    throw new Error(
      `Upstream pinball-physics.js not found at ${PHYSICS_MODULE_PATH}. Set BALL_MODEL_PICKER_DIR.`
    );
  }
  const mod = await import(pathToFileURL(PHYSICS_MODULE_PATH).href);
  cachedUpstream = {
    createPinballState: mod.createPinballState,
    stepPinball: mod.stepPinball,
    PINBALL_DEFAULTS: mod.PINBALL_DEFAULTS,
  };
  return cachedUpstream;
}

/**
 * Deterministic policy: baseline_noop
 * Never triggers a virtual nudge; runs unmodified upstream Plinko/pinball physics.
 */
function policyBaselineNoop(_state, _ctx) {
  return 0;
}

/**
 * Deterministic policy: scripted_timing_nudge
 * Applies bounded virtual nudges strictly on fixed timing intervals during play,
 * aiming to bias the ball rightward toward higher-value pockets (High/Extra High/Ultra)
 * and catch more pegs before pocket capture.
 */
function policyScriptedTiming(state, ctx) {
  if (state.mode !== 'play') return 0;
  if (ctx.nudgesUsed >= VIRTUAL_NUDGE_CONFIG.max_nudges) return 0;
  if (ctx.tick < ctx.nextAllowedNudgeTick) return 0;

  // Deterministic timing schedule (every 22 ticks starting at tick 18)
  if (ctx.tick >= 18 && (ctx.tick - 18) % 22 === 0) {
    // Keep ball inside right-side pocket band without pinning against the right wall
    const slot5Center = (5.5 / 6) * state.width;
    if (state.x < slot5Center - 8) {
      return 1;
    }
    if (state.x > slot5Center + 8) {
      return -1;
    }
  }
  return 0;
}

const POLICIES = {
  baseline_noop: policyBaselineNoop,
  scripted_timing_nudge: policyScriptedTiming,
};

async function runEpisode({ seed = 1337, policyName = 'baseline_noop', maxTicks = MAX_TICKS } = {}) {
  const { createPinballState, stepPinball, PINBALL_DEFAULTS } = await loadUpstream();
  const policyFn = POLICIES[policyName];
  if (!policyFn) {
    throw new Error(`Unknown policy: ${policyName}`);
  }

  const random = makeSeededRandom(seed);
  const pegs = makePegs(BOARD_WIDTH, POCKET_TOP);
  const state = createPinballState({
    width: BOARD_WIDTH,
    height: BOARD_HEIGHT,
    pocketTop: POCKET_TOP,
    pegs,
    random,
    options: { fixedStep: FIXED_STEP },
  });

  const actions = [];
  const uniquePegs = new Set();
  const impactEvents = [];
  let nudgesUsed = 0;
  let nextAllowedNudgeTick = 0;
  let floorImpacts = 0;
  let pegImpacts = 0;
  let tick = 0;
  let trajectoryChecksum = 2166136261 >>> 0;

  const mixFloat = (val) => {
    const quantized = Math.round(val * 1e4) | 0;
    trajectoryChecksum = Math.imul(trajectoryChecksum ^ quantized, 16777619) >>> 0;
  };

  while (!state.landed && tick < maxTicks) {
    const rawAction = policyFn(state, {
      tick,
      nudgesUsed,
      nextAllowedNudgeTick,
      pegImpacts,
      uniquePegCount: uniquePegs.size,
    });
    let appliedAction = 0;

    if (
      (rawAction === -1 || rawAction === 1) &&
      state.mode === VIRTUAL_NUDGE_CONFIG.active_mode &&
      nudgesUsed < VIRTUAL_NUDGE_CONFIG.max_nudges &&
      tick >= nextAllowedNudgeTick
    ) {
      state.vx += rawAction * VIRTUAL_NUDGE_CONFIG.impulse_dvx;
      appliedAction = rawAction;
      nudgesUsed += 1;
      nextAllowedNudgeTick = tick + VIRTUAL_NUDGE_CONFIG.cooldown_ticks;
    }

    actions.push(appliedAction);

    const events = stepPinball(state, PINBALL_DEFAULTS.fixedStep);
    if (events.impacts && events.impacts.length > 0) {
      for (const imp of events.impacts) {
        pegImpacts += 1;
        uniquePegs.add(imp.index);
        impactEvents.push({
          tick,
          peg_index: imp.index,
          x: Number(imp.x.toFixed(3)),
          y: Number(imp.y.toFixed(3)),
          speed: Number(imp.speed.toFixed(3)),
        });
      }
    }
    if (events.floorImpact) {
      floorImpacts += 1;
    }

    mixFloat(state.x);
    mixFloat(state.y);
    mixFloat(state.vx);
    mixFloat(state.vy);
    tick += 1;
  }

  const landedPocket =
    typeof state.target === 'number' && state.target >= 0 && state.target <= 5
      ? state.target
      : Math.max(0, Math.min(5, Math.floor(state.x / (BOARD_WIDTH / 6))));
  const pocketBonus = state.landed ? VIRTUAL_SCORE_CONFIG.pocket_bonus[landedPocket] : 0;
  const virtualScore =
    pegImpacts * VIRTUAL_SCORE_CONFIG.points_per_peg_impact +
    uniquePegs.size * VIRTUAL_SCORE_CONFIG.points_per_unique_peg +
    pocketBonus;

  return {
    game_id: 'ext_js_ball_model_picker',
    commit_sha: COMMIT_SHA,
    level_id: 'plinko_240hz_6pocket_ultra_virtual_score',
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    policy: policyName,
    actions,
    frames_or_moves: tick,
    final_score: virtualScore,
    landed: Boolean(state.landed),
    end_reason: state.landed ? 'landed' : 'max_ticks',
    target_pocket: landedPocket,
    target_label: STOP_LABELS[landedPocket],
    final_x: Number(state.x.toFixed(4)),
    final_y: Number(state.y.toFixed(4)),
    elapsed_sim_sec: Number(state.elapsed.toFixed(6)),
    capture_elapsed_sec: Number(state.captureElapsed.toFixed(6)),
    peg_impacts: pegImpacts,
    unique_pegs_hit: uniquePegs.size,
    floor_impacts: floorImpacts,
    nudges_used: nudgesUsed,
    pocket_bonus: pocketBonus,
    trajectory_fnv1a: `0x${trajectoryChecksum.toString(16).padStart(8, '0')}`,
    sample_impacts: impactEvents.slice(0, 12),
    board: {
      width: BOARD_WIDTH,
      height: BOARD_HEIGHT,
      pocket_top: POCKET_TOP,
      peg_count: pegs.length,
      peg_radius: PEG_RADIUS,
      ball_radius: PINBALL_DEFAULTS.ballRadius,
      fixed_step: PINBALL_DEFAULTS.fixedStep,
      max_play_time: PINBALL_DEFAULTS.maxPlayTime,
    },
    virtual_extensions: {
      upstream_has_native_flippers: false,
      upstream_has_native_score_counter: false,
      disclosure:
        'zanwei/ball-model-picker has no native flippers or score counter. This adapter adds a bounded virtual horizontal nudge ([-1,0,1], impulse_dvx=12, cooldown=20 ticks, max=12 nudges during play) and a deterministic virtual score (10/peg impact + 25/unique peg + pocket bonus [10,20,40,80,150,300]).',
      nudge_config: VIRTUAL_NUDGE_CONFIG,
      score_config: VIRTUAL_SCORE_CONFIG,
    },
  };
}

module.exports = {
  COMMIT_SHA,
  TICK_RATE_HZ,
  BOARD_WIDTH,
  BOARD_HEIGHT,
  POCKET_TOP,
  STOP_LABELS,
  VIRTUAL_NUDGE_CONFIG,
  VIRTUAL_SCORE_CONFIG,
  UPSTREAM_CHECKOUT,
  PHYSICS_MODULE_PATH,
  POLICIES,
  makePegs,
  makeSeededRandom,
  runEpisode,
};
