import crypto from "node:crypto";
import {
  makeFftPlan,
  fftMagnitudes,
  getIntensities,
  getBeatIndexes,
  PointsManager,
  BlockCollisionSweep,
  BLOCKS_DEFAULTS,
  removeNearBeats,
  generateTrack,
} from "./upstream_bundle.mjs";

export const COMMIT_SHA = "4dd7af691aef";
export const COMMIT_SHA_FULL = "4dd7af691aef95b394b40d97b2769d0b93919745";
export const GAME_ID = "ext_js_vibez_surf";
export const TICK_RATE_HZ = 60;
export const DT = 1 / TICK_RATE_HZ;
export const FFT_WINDOW_SIZE = 4096;
export const SAMPLE_RATE = 44100;
export const CHANNELS = 2;

// Exact upstream constants from src/player/playerController.ts and src/blocks/collisionSweep.ts
export const KEYBOARD_LATERAL_PER_SEC = 14;
export const MAX_INPUT_OFFSET = 5;
export const STEP_PER_TICK = KEYBOARD_LATERAL_PER_SEC * DT;
export const PICK_SPHERE_RADIUS = 0.6;
export const PICK_THRESHOLD = PICK_SPHERE_RADIUS + BLOCKS_DEFAULTS.blockSize.z / 2; // 0.975
export const WINDOW_BEFORE = 0.0003;
export const WINDOW_AFTER = 0.0003;
export const MAX_P = 1023 / 1024;

export const TRACK_CONFIGS = {
  neon_cruise_120bpm: {
    level_id: "neon_cruise_120bpm",
    duration_sec: 30,
    bpm: 120,
    low_skip_sec: 0.5,
    high_skip_sec: 0.5,
    low_thresh: 0.1,
    high_thresh: 0.025,
    low_prob: 0.92,
    high_prob: 0.55,
    sub_beat: 2,
  },
  pulse_sprint_150bpm: {
    level_id: "pulse_sprint_150bpm",
    duration_sec: 30,
    bpm: 150,
    low_skip_sec: 0.5,
    high_skip_sec: 0.5,
    low_thresh: 0.1,
    high_thresh: 0.025,
    low_prob: 0.96,
    high_prob: 0.72,
    sub_beat: 2,
  },
  cyber_rush_180bpm: {
    level_id: "cyber_rush_180bpm",
    duration_sec: 30,
    bpm: 180,
    low_skip_sec: 0.5,
    high_skip_sec: 0.5,
    low_thresh: 0.1,
    high_thresh: 0.025,
    low_prob: 0.98,
    high_prob: 0.85,
    sub_beat: 3,
  },
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates deterministic interleaved stereo PCM samples for a rhythmic track
 * so the real upstream FFT, intensity, beat-detection, and spline track
 * generator run unmodified.
 */
export function synthesizeTrackAudio(trackId, seed) {
  const cfg = TRACK_CONFIGS[trackId];
  if (!cfg) throw new Error(`Unknown trackId: ${trackId}`);
  const rng = mulberry32((seed * 2654435761) ^ trackId.length * 97);
  const totalFrames = Math.floor(cfg.duration_sec * SAMPLE_RATE);
  const samples = new Float32Array(totalFrames * CHANNELS);

  const beatSec = 60 / cfg.bpm;
  const lowHitTimes = [];
  const highHitTimes = [];

  for (let t = 1.0; t < cfg.duration_sec - 1.2; t += beatSec) {
    if (rng() < cfg.low_prob) {
      const jitter = (rng() - 0.5) * 0.06;
      lowHitTimes.push(t + jitter);
    }
    const subStep = beatSec / cfg.sub_beat;
    for (let s = 1; s < cfg.sub_beat; s++) {
      if (rng() < cfg.high_prob) {
        const jitter = (rng() - 0.5) * 0.04;
        highHitTimes.push(t + s * subStep + jitter);
      }
    }
  }

  // Paint percussive low kicks (energy near 20-80 Hz bin) and crisp high hats (~7500 Hz)
  const kickLen = Math.floor(0.11 * SAMPLE_RATE);
  const hatLen = Math.floor(0.06 * SAMPLE_RATE);

  for (const hitT of lowHitTimes) {
    const startF = Math.max(0, Math.floor(hitT * SAMPLE_RATE));
    const endF = Math.min(totalFrames, startF + kickLen);
    const amp = 0.72 + rng() * 0.25;
    for (let f = startF; f < endF; f++) {
      const dt = (f - startF) / SAMPLE_RATE;
      const env = Math.exp(-dt * 28);
      const val = amp * env * Math.sin(2 * Math.PI * 52 * dt);
      const idx = f * CHANNELS;
      samples[idx] = Math.max(-1, Math.min(1, samples[idx] + val));
      samples[idx + 1] = Math.max(-1, Math.min(1, samples[idx + 1] + val));
    }
  }

  for (const hitT of highHitTimes) {
    const startF = Math.max(0, Math.floor(hitT * SAMPLE_RATE));
    const endF = Math.min(totalFrames, startF + hatLen);
    const amp = 0.45 + rng() * 0.35;
    for (let f = startF; f < endF; f++) {
      const dt = (f - startF) / SAMPLE_RATE;
      const env = Math.exp(-dt * 55);
      const val = amp * env * Math.sin(2 * Math.PI * 7500 * dt);
      const idx = f * CHANNELS;
      samples[idx] = Math.max(-1, Math.min(1, samples[idx] + val));
      samples[idx + 1] = Math.max(-1, Math.min(1, samples[idx + 1] + val));
    }
  }

  // Subtle melodic carrier so spline slopes/colors evolve smoothly
  const baseFreq = 110 + (seed % 7) * 15;
  for (let f = 0; f < totalFrames; f++) {
    const t = f / SAMPLE_RATE;
    const mod = 0.08 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 0.25 * t)) * Math.sin(2 * Math.PI * baseFreq * t);
    const idx = f * CHANNELS;
    samples[idx] = Math.max(-1, Math.min(1, samples[idx] + mod));
    samples[idx + 1] = Math.max(-1, Math.min(1, samples[idx + 1] + mod));
  }

  return { samples, cfg };
}

/**
 * Headless equivalent of BlocksManager data generation using the exact verbatim
 * upstream removeNearBeats and appendBeats lane/endP formulas (no WebGL required).
 */
export function buildBlocksFromBeats(splinePointCount, lowBeatIndexes, highBeatIndexes) {
  const lowBeats = [...lowBeatIndexes];
  const highBeats = removeNearBeats(lowBeats, highBeatIndexes, 5);
  const entries = [];
  const denom = splinePointCount - 4;

  const appendBeats = (beatIndexes) => {
    if (beatIndexes.length === 0) return;
    let previousIndex = beatIndexes[0];
    for (const beatIndex of beatIndexes) {
      let noise;
      if ((beatIndex % 3) - 1 === (previousIndex % 3) - 1) {
        noise = (beatIndex % 2) + 1;
      } else {
        noise = 0;
      }
      previousIndex = beatIndex + noise;
      const endP = (beatIndex + 4) / denom;
      const lane = ((beatIndex + noise) % 3) - 1;
      const zOffset = lane * BLOCKS_DEFAULTS.maxDistanceFromCenter;
      entries.push({ endP, zOffset, lane });
    }
  };

  appendBeats(lowBeats);
  appendBeats(highBeats);

  const pickedAt = new Float32Array(entries.length).fill(-1);
  return {
    entriesForTest: entries,
    totalCount: entries.length,
    lowCount: lowBeats.length,
    highCount: highBeats.length,
    pickedAt,
    pick(blockIndex, time) {
      pickedAt[blockIndex] = time;
    },
    resetAllPicks() {
      pickedAt.fill(-1);
    },
  };
}

/**
 * Builds the complete deterministic track & block layout using upstream code.
 */
export function buildScenario(trackId, seed) {
  const { samples, cfg } = synthesizeTrackAudio(trackId, seed);
  const intensities = getIntensities(samples, FFT_WINDOW_SIZE);

  // Real upstream FFT pipeline
  const plan = makeFftPlan(FFT_WINDOW_SIZE);
  const chunkCount = Math.floor(samples.length / FFT_WINDOW_SIZE);
  const spectrum = new Array(chunkCount);
  const workIn = new Float32Array(FFT_WINDOW_SIZE);
  const scratchRe = new Float32Array(FFT_WINDOW_SIZE);
  const scratchIm = new Float32Array(FFT_WINDOW_SIZE);

  for (let i = 0; i < chunkCount; i++) {
    workIn.set(samples.subarray(i * FFT_WINDOW_SIZE, (i + 1) * FFT_WINDOW_SIZE));
    const out = new Float32Array(FFT_WINDOW_SIZE);
    fftMagnitudes(plan, workIn, out, scratchRe, scratchIm);
    spectrum[i] = out;
  }

  // Real upstream beat detection (matching src/main.ts lines 313-314)
  const lowBeats = getBeatIndexes(spectrum, SAMPLE_RATE, CHANNELS, 20, cfg.low_thresh, cfg.low_skip_sec);
  const highBeats = getBeatIndexes(spectrum, SAMPLE_RATE, CHANNELS, 7500, cfg.high_thresh, cfg.high_skip_sec);

  // Real upstream spline & ribbon track generator
  const trackData = generateTrack(intensities);

  // Headless block list with exact upstream formulas
  const blocks = buildBlocksFromBeats(trackData.splinePointCount, lowBeats, highBeats);

  // Sorted order matches BlockCollisionSweep
  const sortedBlocks = blocks.entriesForTest
    .map((e, idx) => ({ ...e, blockIndex: idx }))
    .sort((a, b) => a.endP - b.endP);

  // Total ticks to cover full track completion (plus tiny flush past maxEndP)
  const totalTicks = Math.ceil(cfg.duration_sec * TICK_RATE_HZ);

  // Theoretical max score from real PointsManager
  const maxPointsMgr = new PointsManager();
  maxPointsMgr.computeTotal(blocks.totalCount);

  return {
    trackId,
    seed,
    durationSec: cfg.duration_sec,
    bpm: cfg.bpm,
    totalTicks,
    chunkCount,
    splinePointCount: trackData.splinePointCount,
    slopeIntensity: trackData.slopeIntensity,
    lowBeatsCount: lowBeats.length,
    highBeatsCount: highBeats.length,
    blocks,
    sortedBlocks,
    maxPossibleScore: maxPointsMgr.totalTrackPoints,
  };
}

/**
 * Steps a full deterministic replay using the exact upstream PlayerController
 * lateral steering physics, BlockCollisionSweep, and PointsManager.
 * actions: array of "L" | "N" | "R" (length === scenario.totalTicks).
 */
export function runReplay(scenario, actions) {
  const { durationSec, totalTicks, blocks } = scenario;
  blocks.resetAllPicks();

  const points = new PointsManager();
  points.reset();
  points.computeTotal(blocks.totalCount);

  const sweep = new BlockCollisionSweep(blocks, points);

  let inputScalar = 0;
  let combo = 0;
  let maxCombo = 0;
  let steeringSwitches = 0;
  let prevAction = "N";
  let totalLateralTravel = 0;
  let pickErrorSum = 0;
  let pickErrorCount = 0;
  let maxAbsPickError = 0;

  const pickEvents = [];
  const missEvents = [];

  const onPick = (blockIndex, lane, time) => {
    combo++;
    if (combo > maxCombo) maxCombo = combo;
    const zOffset = blocks.entriesForTest[blockIndex].zOffset;
    const err = Math.abs(inputScalar - zOffset);
    pickErrorSum += err;
    pickErrorCount++;
    if (err > maxAbsPickError) maxAbsPickError = err;
    pickEvents.push([blockIndex, lane, Number(time.toFixed(4))]);
  };

  const onMiss = (blockIndex, lane, time) => {
    combo = 0;
    missEvents.push([blockIndex, lane, Number(time.toFixed(4))]);
  };

  for (let tick = 0; tick < totalTicks; tick++) {
    const a = actions[tick] ?? "N";
    if (a !== prevAction) {
      steeringSwitches++;
      prevAction = a;
    }

    // Exact PlayerController keyAxis semantics:
    //   LEFT ("L"):  keyAxis = +1 => keyInput = -14 * dt  (moves toward -Z)
    //   RIGHT ("R"): keyAxis = -1 => keyInput = +14 * dt  (moves toward +Z)
    //   NEUTRAL("N"):keyAxis =  0 => keyInput = 0
    const keyAxis = a === "L" ? 1 : a === "R" ? -1 : 0;
    const keyInput = -keyAxis * KEYBOARD_LATERAL_PER_SEC * DT;
    const nextScalar = Math.max(-MAX_INPUT_OFFSET, Math.min(MAX_INPUT_OFFSET, inputScalar + keyInput));
    totalLateralTravel += Math.abs(nextScalar - inputScalar);
    inputScalar = nextScalar;

    const time = (tick + 1) * DT;
    const rawP = Math.max(0, time / durationSec);
    const currentP = Math.min(MAX_P, rawP);

    sweep.update(currentP, inputScalar, time, { onPick, onMiss });
  }

  const actionsStr = actions.join("");
  const actionsSha = "sha256:" + crypto.createHash("sha256").update(actionsStr).digest("hex");

  const resolvedCount = points.pickedCount + points.missedCount;
  const accuracyPct = blocks.totalCount > 0 ? Number(((points.pickedCount / blocks.totalCount) * 100).toFixed(4)) : 100;
  const scorePct = points.totalTrackPoints > 0 ? Number(((points.currentPoints / points.totalTrackPoints) * 100).toFixed(4)) : 100;
  const completionPct = Number(((Math.min(totalTicks * DT, durationSec) / durationSec) * 100).toFixed(2));

  const digestPayload = JSON.stringify({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.trackId,
    rng_seed: scenario.seed,
    total_ticks: totalTicks,
    final_score: points.currentPoints,
    total_track_points: points.totalTrackPoints,
    picked: points.pickedCount,
    missed: points.missedCount,
    resolved: resolvedCount,
    max_combo: maxCombo,
    final_lateral: Number(inputScalar.toFixed(6)),
    total_travel: Number(totalLateralTravel.toFixed(6)),
    steering_switches: steeringSwitches,
    actions_sha256: actionsSha,
  });
  const determinismHash = "sha256:" + crypto.createHash("sha256").update(digestPayload).digest("hex");

  return {
    final_score: points.currentPoints,
    max_possible_score: points.totalTrackPoints,
    score_pct: scorePct,
    picked_count: points.pickedCount,
    missed_count: points.missedCount,
    unresolved_count: blocks.totalCount - resolvedCount,
    total_blocks: blocks.totalCount,
    accuracy_pct: accuracyPct,
    combo,
    max_combo: maxCombo,
    full_combo: points.missedCount === 0 && points.pickedCount === blocks.totalCount,
    track_completion_pct: completionPct,
    ticks: totalTicks,
    final_lateral: Number(inputScalar.toFixed(4)),
    total_lateral_travel: Number(totalLateralTravel.toFixed(4)),
    steering_switches: steeringSwitches,
    mean_abs_pick_error: pickErrorCount > 0 ? Number((pickErrorSum / pickErrorCount).toFixed(4)) : 0,
    max_abs_pick_error: Number(maxAbsPickError.toFixed(4)),
    actions_sha256: actionsSha,
    determinism_hash: determinismHash,
  };
}
