import crypto from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const REPO_SLUG = "OBdangshang07/Opus5_rhythm_game";
export const COMMIT_SHA = "02c1bd5c266b552ae69787eda5f3d704eb7dae40";
export const GAME_ID = "ext_js_opus5_rhythm";
export const DEFAULT_TICK_HZ = 60;
export const DEFAULT_SRC_ROOT =
  process.env.OPUS5_SRC_ROOT ||
  "/tmp/open-tas-ext-batch27/src/OBdangshang07__Opus5_rhythm_game";

// Import unmodified upstream core directly.
const coreUrl = (rel) => pathToFileURL(path.join(DEFAULT_SRC_ROOT, rel)).href;
const { GameEngine } = await import(coreUrl("client/src/core/game/GameEngine.ts"));
const { DEFAULT_CONFIG } = await import(coreUrl("client/src/core/types.ts"));
const { windowsFor, scaleWindows, TAIL_SCALE } = await import(
  coreUrl("client/src/core/game/Judge.ts")
);

// Built-in tracks and tier definitions mirrored verbatim from server/src/db/seed.ts
// so we avoid DB/store side effects while producing identical built-in charts.
export const BUILTIN_TRACKS = [
  { id: "builtin:first-steps", title: "First Steps", artist: "NeonBeat Audio Lab", bpm: 96, bars: 24 },
  { id: "builtin:crystal-rain", title: "Crystal Rain", artist: "NeonBeat Audio Lab", bpm: 112, bars: 32 },
  { id: "builtin:neon-pulse", title: "Neon Pulse", artist: "NeonBeat Audio Lab", bpm: 128, bars: 32 },
  { id: "builtin:midnight-drive", title: "Midnight Drive", artist: "NeonBeat Audio Lab", bpm: 140, bars: 36 },
  { id: "builtin:hyper-circuit", title: "Hyper Circuit", artist: "NeonBeat Audio Lab", bpm: 174, bars: 40 },
  { id: "builtin:void-runner", title: "Void Runner", artist: "NeonBeat Audio Lab", bpm: 192, bars: 48 },
];

export const TIERS = {
  beginner: { name: "Beginner", level: 1, od: 2, step: 1, density: 0.95, hold: 0.1, slide: 0, chord: 0, dynamics: 0.2 },
  easy: { name: "Easy", level: 2, od: 3, step: 0.5, density: 1.0, hold: 0.15, slide: 0, chord: 0.04, dynamics: 0.5 },
  normal: { name: "Normal", level: 4, od: 4.5, step: 0.5, density: 1.5, hold: 0.14, slide: 0.04, chord: 0.18, dynamics: 0.8 },
  hard: { name: "Hard", level: 7, od: 6, step: 0.25, density: 1.9, hold: 0.12, slide: 0.09, chord: 0.34, dynamics: 1 },
  insane: { name: "Insane", level: 10, od: 8, step: 0.25, density: 2.7, hold: 0.1, slide: 0.13, chord: 0.5, dynamics: 1 },
  extra: { name: "Extra", level: 13, od: 9, step: 0.25, density: 3.4, hold: 0.08, slide: 0.15, chord: 0.6, dynamics: 1 },
};

export const CHART_SETS = {
  "builtin:first-steps": [
    { tier: "beginner", keyMode: 4 },
    { tier: "easy", keyMode: 4 },
    { tier: "normal", keyMode: 4, level: 3 },
  ],
  "builtin:crystal-rain": [
    { tier: "beginner", keyMode: 4, level: 2 },
    { tier: "easy", keyMode: 4, level: 3 },
    { tier: "normal", keyMode: 4 },
    { tier: "hard", keyMode: 6, level: 6 },
  ],
  "builtin:neon-pulse": [
    { tier: "easy", keyMode: 4, level: 3 },
    { tier: "normal", keyMode: 4 },
    { tier: "hard", keyMode: 6 },
    { tier: "insane", keyMode: 8 },
  ],
  "builtin:midnight-drive": [
    { tier: "easy", keyMode: 4, level: 3 },
    { tier: "normal", keyMode: 4, level: 5 },
    { tier: "hard", keyMode: 6, level: 8 },
    { tier: "insane", keyMode: 8, level: 11 },
  ],
  "builtin:hyper-circuit": [
    { tier: "normal", keyMode: 4 },
    { tier: "hard", keyMode: 6 },
    { tier: "insane", keyMode: 8 },
  ],
  "builtin:void-runner": [
    { tier: "hard", keyMode: 6, level: 9 },
    { tier: "insane", keyMode: 8, level: 12 },
    { tier: "extra", keyMode: 8 },
  ],
};

export function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generatePattern(bpm, bars, opt) {
  const rand = mulberry32(opt.seed);
  const beatMs = 60_000 / bpm;
  const totalBeats = bars * 4;
  const notes = [];
  const laneBusyUntil = new Array(opt.keyMode).fill(-1);
  const reserve = (lane, until) => {
    if (until > laneBusyUntil[lane]) laneBusyUntil[lane] = until;
  };
  let lastLane = -1;
  const holdOptions = opt.step >= 1 ? [2, 3] : [1, 1.5, 2, 3];

  for (let beat = 4; beat < totalBeats - 2; beat += opt.step) {
    const t = beat * beatMs;
    const inBar = ((beat % 4) + 4) % 4;
    const isDownbeat = Math.abs(inBar) < 1e-6;
    const onBeat = Math.abs(inBar - Math.round(inBar)) < 1e-6;
    const onHalf = Math.abs(inBar * 2 - Math.round(inBar * 2)) < 1e-6;

    let p;
    if (isDownbeat) p = 0.98;
    else if (onBeat) p = Math.min(0.95, opt.density * 0.7);
    else if (onHalf) p = Math.min(0.8, opt.density * 0.42);
    else p = Math.min(0.6, opt.density * 0.22);

    const phase = beat / totalBeats;
    const intensity = 0.55 + 0.45 * Math.sin(phase * Math.PI * 3 - Math.PI / 2);
    p *= 1 - opt.dynamics + opt.dynamics * (0.6 + 0.7 * intensity);

    if (rand() > p) continue;

    const free = [];
    for (let l = 0; l < opt.keyMode; l++) if (laneBusyUntil[l] <= t) free.push(l);
    if (!free.length) continue;

    const preferred = free.filter((l) => l !== lastLane);
    const pool = preferred.length ? preferred : free;
    const lane = pool[Math.floor(rand() * pool.length)];

    const roll = rand();
    if (roll < opt.holdChance && onBeat) {
      const d = holdOptions[Math.floor(rand() * holdOptions.length)] * beatMs;
      notes.push({ t, lane, type: "hold", d });
      reserve(lane, t + d + beatMs * 0.4);
    } else if (roll < opt.holdChance + opt.slideChance) {
      const dir = rand() < 0.5 ? -1 : 1;
      const span = 1 + Math.floor(rand() * Math.max(1, opt.keyMode / 4));
      let toLane = lane + dir * span;
      if (toLane < 0 || toLane >= opt.keyMode) toLane = lane - dir * span;
      const d = beatMs * 0.5;
      const destUsable =
        toLane >= 0 && toLane < opt.keyMode && toLane !== lane && laneBusyUntil[toLane] <= t + d;
      if (!destUsable) {
        notes.push({ t, lane, type: "tap" });
        reserve(lane, t + beatMs * 0.2);
      } else {
        notes.push({ t, lane, type: "slide", toLane, d });
        reserve(lane, t + d + beatMs * 0.2);
        reserve(toLane, t + d + Math.max(beatMs * 0.2, 200));
      }
    } else {
      notes.push({ t, lane, type: "tap" });
      reserve(lane, t + beatMs * 0.15);

      if (isDownbeat && rand() < opt.chordChance) {
        const others = free.filter((l) => Math.abs(l - lane) >= 2);
        if (others.length) {
          const l2 = others[Math.floor(rand() * others.length)];
          notes.push({ t, lane: l2, type: "tap" });
          reserve(l2, t + beatMs * 0.15);
        }
      }
    }
    lastLane = lane;
  }

  return notes.sort((a, b) => a.t - b.t || a.lane - b.lane);
}

export function buildBuiltinChart(trackIndex, tierKey, keyMode, overrideSeed = null) {
  const track = BUILTIN_TRACKS[trackIndex];
  const tier = TIERS[tierKey];
  const set = CHART_SETS[track.id] || [];
  const di = set.findIndex((e) => e.tier === tierKey && e.keyMode === keyMode);
  if (di < 0) throw new Error(`Chart not found: ${track.id} ${tierKey} ${keyMode}k`);
  const entry = set[di];
  const beatMs = 60_000 / track.bpm;
  const duration = Math.round(track.bars * 4 * beatMs);
  const defaultSeed = 0x9e3779b9 ^ (track.bpm * 1013 + trackIndex * 7919 + di * 104729);
  const seed = overrideSeed === null ? defaultSeed : overrideSeed;

  const notes = generatePattern(track.bpm, track.bars, {
    keyMode: entry.keyMode,
    step: tier.step,
    density: tier.density,
    holdChance: tier.hold,
    slideChance: tier.slide,
    chordChance: tier.chord,
    dynamics: tier.dynamics,
    seed,
  });

  const slug = track.id.replace("builtin:", "builtin-");
  return {
    id: `${slug}-${tierKey}-${keyMode}k`,
    title: track.title,
    artist: track.artist,
    difficulty: tier.name,
    level: entry.level ?? tier.level,
    keyMode: entry.keyMode,
    bpm: track.bpm,
    offset: 0,
    od: tier.od,
    audioUrl: track.id,
    duration,
    notes,
    seed,
  };
}

/** Deterministic headless AudioEngine stub mirroring client/tests/engine.spec.ts. */
function makeFakeAudio(clockRef) {
  let startedAtCtx = 0;
  let startedAtOffset = 0;
  let playing = false;
  let paused = 0;
  let _rate = 1;
  return {
    ctx: {
      get currentTime() {
        return clockRef.now / 1000;
      },
    },
    durationMs: 0,
    hitsounds: 0,
    get rate() {
      return _rate;
    },
    get isPlaying() {
      return playing;
    },
    setRate(r) {
      if (r === _rate) return;
      const pos = this.positionMs();
      _rate = r;
      if (playing) this.play(pos, r);
    },
    play(offsetMs = 0, rate = 1, whenCtx = undefined) {
      _rate = rate;
      startedAtOffset = offsetMs;
      startedAtCtx = whenCtx ?? clockRef.now / 1000;
      playing = true;
    },
    pause() {
      paused = this.positionMs();
      playing = false;
    },
    stop() {
      paused = 0;
      playing = false;
    },
    seek(offsetMs) {
      paused = offsetMs;
      startedAtOffset = offsetMs;
      startedAtCtx = clockRef.now / 1000;
    },
    positionMs() {
      if (!playing) return paused;
      return startedAtOffset + (clockRef.now / 1000 - startedAtCtx) * 1000 * _rate;
    },
    hitsound() {
      this.hitsounds++;
    },
  };
}

function encodeEvents(events) {
  // Sort deterministically: timestamp ascending, release (0) before press (1) at ties, then lane.
  const sorted = events.slice().sort((a, b) => a.t10 - b.t10 || a.down - b.down || a.lane - b.lane);
  const flat = new Array(sorted.length * 3);
  for (let i = 0; i < sorted.length; i++) {
    flat[i * 3] = sorted[i].t10;
    flat[i * 3 + 1] = sorted[i].lane;
    flat[i * 3 + 2] = sorted[i].down;
  }
  return flat;
}

/** 100% All-Perfect / Full-Combo TAS replay solver for taps, holds, and slides. */
export function solvePerfectReplay(chart) {
  const events = [];
  for (const n of chart.notes) {
    const tHead = Math.round(n.t * 10);
    events.push({ t10: tHead, lane: n.lane, down: 1 });
    if (n.type === "hold") {
      const d = Math.max(30, n.d ?? 200);
      events.push({ t10: Math.round((n.t + d) * 10), lane: n.lane, down: 0 });
    } else if (n.type === "slide") {
      const d = Math.max(30, n.d ?? 140);
      const toLane = n.toLane ?? n.lane;
      events.push({ t10: Math.round((n.t + d) * 10), lane: toLane, down: 1 });
    }
  }
  return encodeEvents(events);
}

/** Seeded Box-Muller Gaussian timing jitter + occasional drops for noisy baseline. */
export function buildNoisyBaselineReplay(chart, seed, jitterStdMs = 28, dropProb = 0.03) {
  const rand = mulberry32(seed);
  const gauss = () => {
    const u1 = Math.max(1e-9, rand());
    const u2 = rand();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };
  const events = [];
  for (const n of chart.notes) {
    if (rand() < dropProb) continue; // missed note head
    const headErr = gauss() * jitterStdMs;
    const tHead = Math.round((n.t + headErr) * 10);
    events.push({ t10: tHead, lane: n.lane, down: 1 });
    if (n.type === "hold") {
      const d = Math.max(30, n.d ?? 200);
      const tailErr = gauss() * jitterStdMs * 1.4;
      events.push({ t10: Math.round((n.t + d + tailErr) * 10), lane: n.lane, down: 0 });
    } else if (n.type === "slide") {
      const d = Math.max(30, n.d ?? 140);
      const toLane = n.toLane ?? n.lane;
      const tailErr = gauss() * jitterStdMs * 1.2;
      events.push({ t10: Math.round((n.t + d + tailErr) * 10), lane: toLane, down: 1 });
    }
  }
  return encodeEvents(events);
}

/** Convert flat [t10, lane, down] replay into compact action strings. */
export function replayToActions(replay) {
  const actions = [];
  for (let i = 0; i + 2 < replay.length; i += 3) {
    const t10 = replay[i];
    const lane = replay[i + 1];
    const down = replay[i + 2];
    actions.push(`${lane}:${down === 1 ? "d" : "u"}@${t10}`);
  }
  return actions;
}

/** Run an explicit replay through unmodified GameEngine at fixed dt (default 60 Hz). */
export function runReplay(chart, replay, opts = {}) {
  const tickHz = opts.tickHz ?? DEFAULT_TICK_HZ;
  const mods = opts.mods ?? [];
  const leadInMs = opts.leadInMs ?? 1000;
  const dt = 1000 / tickHz;
  const clockRef = { now: 1000 };
  const origPerfNow = performance.now;
  performance.now = () => clockRef.now;

  try {
    const audio = makeFakeAudio(clockRef);
    const engine = new GameEngine({
      chart,
      mods,
      config: { ...DEFAULT_CONFIG, audioOffset: 0, visualOffset: 0 },
      audio,
      autoplay: false,
      replay,
      leadInMs,
    });
    engine.start();

    let ticks = 0;
    const maxTicks = Math.ceil((chart.duration + leadInMs + 5000) / dt);
    while (engine.state !== "finished" && ticks < maxTicks) {
      clockRef.now += dt;
      engine.update();
      ticks++;
    }
    const res = engine.result();
    const w = windowsFor(chart.od);
    const tw = scaleWindows(w, TAIL_SCALE);
    const absErrors = res.samples.map((s) => Math.abs(s.error));
    const meanAbsErr =
      absErrors.length > 0
        ? Math.round((absErrors.reduce((a, b) => a + b, 0) / absErrors.length) * 10000) / 10000
        : 0;
    const maxAbsErr =
      absErrors.length > 0 ? Math.round(Math.max(...absErrors) * 10000) / 10000 : 0;

    const digestPayload = JSON.stringify({
      chartId: res.chartId,
      score: res.score,
      accuracy: res.accuracy,
      maxCombo: res.maxCombo,
      rank: res.rank,
      counts: res.counts,
      timing: res.timing,
      ticks,
      totalJudgements: res.totalJudgements,
      samples: res.samples,
      replay,
    });
    const sha256 = crypto.createHash("sha256").update(digestPayload).digest("hex");

    return {
      result: res,
      ticks,
      tickHz,
      windows: w,
      tailWindows: tw,
      meanAbsErrMs: meanAbsErr,
      maxAbsErrMs: maxAbsErr,
      sha256,
    };
  } finally {
    performance.now = origPerfNow;
  }
}
