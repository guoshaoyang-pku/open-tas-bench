/**
 * ext_js_typejoy — Pure TRUE-TAS headless deterministic adapter for ahrazzle/typejoy.
 *
 * Loads upstream TypeScript source files directly via Node v22 module.stripTypeScriptTypes
 * and drives the real RawBus -> NormalizedBus -> BeatClockJudge -> StaticBeatMap /
 * BeatMapGenerator pipeline on a deterministic fixed-dt tick clock (120 Hz default).
 *
 * Upstream: https://github.com/ahrazzle/typejoy (MIT, SHA f731cc9021)
 */

import crypto from "node:crypto";
import fs from "node:fs";
import module from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const GAME_ID = "ext_js_typejoy";
export const REPO = "ahrazzle/typejoy";
export const COMMIT_SHA = "f731cc9021";
export const LICENSE = "MIT";
export const DEFAULT_TICK_RATE_HZ = 120;

const DEFAULT_SOURCE_DIR = "/tmp/open-tas-ext-batch27/src/ahrazzle__typejoy/src";
const DEFAULT_STRIP_DIR = "/tmp/open-tas-ext-batch27/stripped_typejoy";

const UPSTREAM_MODULES = [
  "types",
  "BeatMap",
  "beatmap-generator",
  "BeatClockJudge",
  "RawBus",
  "NormalizedBus",
];

// Representative beatmap definitions spanning all 5 upstream difficulty tiers & BPM range.
export const CHART_DEFS = [
  {
    id: "demo_easy_40bpm",
    title: "Demo Hello World (Easy 40 BPM)",
    content: "hello world",
    bpm: 40,
    difficulty: "easy",
    seed: 0,
  },
  {
    id: "demo_medium_60bpm",
    title: "Demo Hello World (Medium 60 BPM)",
    content: "hello world",
    bpm: 60,
    difficulty: "medium",
    seed: 0,
  },
  {
    id: "pangram_hard_120bpm",
    title: "Pangram Drill (Hard 120 BPM)",
    content: "the quick brown fox jumps over the lazy dog",
    bpm: 120,
    difficulty: "hard",
    seed: 42,
  },
  {
    id: "rhythm_expert_180bpm",
    title: "Rhythm Streak (Expert 180 BPM)",
    content: "practice makes perfect rhythm on every single beat",
    bpm: 180,
    difficulty: "expert",
    seed: 101,
  },
  {
    id: "speed_impossible_240bpm",
    title: "Speed Test (Impossible 240 BPM)",
    content: "fast fingers keep steady tempo without missing one key",
    bpm: 240,
    difficulty: "impossible",
    seed: 777,
  },
];

// US QWERTY code map aligned with upstream NormalizedBus.ts
const CHAR_TO_CODE = (() => {
  const m = new Map();
  m.set(" ", "Space");
  for (let i = 0; i < 26; i++) {
    const ch = String.fromCharCode(97 + i);
    m.set(ch, `Key${ch.toUpperCase()}`);
    m.set(ch.toUpperCase(), `Key${ch.toUpperCase()}`);
  }
  const digits = "0123456789";
  for (const d of digits) m.set(d, `Digit${d}`);
  m.set("`", "Backquote");
  m.set("-", "Minus");
  m.set("=", "Equal");
  m.set("[", "BracketLeft");
  m.set("]", "BracketRight");
  m.set("\\", "Backslash");
  m.set(";", "Semicolon");
  m.set("'", "Quote");
  m.set(",", "Comma");
  m.set(".", "Period");
  m.set("/", "Slash");
  return m;
})();

export function charToKeyCode(ch) {
  return CHAR_TO_CODE.get(ch) ?? `Key${ch.toUpperCase()}`;
}

let cachedCore = null;

/**
 * Strip upstream TypeScript modules with Node v22 module.stripTypeScriptTypes
 * and dynamically import the live upstream core classes.
 */
export async function loadUpstreamCore(options = {}) {
  if (cachedCore && !options.forceReload) return cachedCore;

  const sourceDir = options.sourceDir ?? process.env.TYPEJOY_SRC ?? DEFAULT_SOURCE_DIR;
  const stripDir = options.stripDir ?? DEFAULT_STRIP_DIR;

  fs.mkdirSync(stripDir, { recursive: true });
  fs.writeFileSync(path.join(stripDir, "package.json"), JSON.stringify({ type: "module" }) + "\n");

  const strippedHashes = {};
  for (const name of UPSTREAM_MODULES) {
    const tsPath = path.join(sourceDir, `${name}.ts`);
    const jsPath = path.join(stripDir, `${name}.js`);
    const tsSource = fs.readFileSync(tsPath, "utf8");
    const stripped = module.stripTypeScriptTypes(tsSource, {
      mode: "strip",
      sourceUrl: tsPath,
    });
    fs.writeFileSync(jsPath, stripped, "utf8");
    strippedHashes[name] = crypto.createHash("sha256").update(stripped).digest("hex").slice(0, 12);
  }

  const typesMod = await import(pathToFileURL(path.join(stripDir, "types.js")).href);
  const beatMapMod = await import(pathToFileURL(path.join(stripDir, "BeatMap.js")).href);
  const genMod = await import(pathToFileURL(path.join(stripDir, "beatmap-generator.js")).href);
  const judgeMod = await import(pathToFileURL(path.join(stripDir, "BeatClockJudge.js")).href);
  const rawBusMod = await import(pathToFileURL(path.join(stripDir, "RawBus.js")).href);
  const normBusMod = await import(pathToFileURL(path.join(stripDir, "NormalizedBus.js")).href);

  cachedCore = {
    sourceDir,
    stripDir,
    strippedHashes,
    TIMING_WINDOWS: typesMod.TIMING_WINDOWS,
    accuracyToRanking: typesMod.accuracyToRanking,
    StaticBeatMap: beatMapMod.StaticBeatMap,
    BeatMapGenerator: genMod.BeatMapGenerator,
    LEAD_IN_MS: genMod.LEAD_IN_MS,
    BeatClockJudge: judgeMod.BeatClockJudge,
    RawBus: rawBusMod.RawBus,
    NormalizedBus: normBusMod.NormalizedBus,
  };
  return cachedCore;
}

/** Deterministic PRNG (mulberry32). */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Generate a StaticBeatMap for a chart definition using upstream BeatMapGenerator. */
export function buildChart(core, chartDef) {
  const generator = new core.BeatMapGenerator();
  const notes = generator.generate(chartDef.content, {
    bpm: chartDef.bpm,
    difficulty: chartDef.difficulty,
  });
  const beatMap = new core.StaticBeatMap(notes);
  return { chartDef, beatMap, windows: core.TIMING_WINDOWS[chartDef.difficulty] };
}

/** Encode an action tuple into compact canonical replay string: "tick:phase:char". */
function encodeAction(tick, phase, ch) {
  // Encode space cleanly as "SPACE" so splitting on ":" is unambiguous.
  const keyTok = ch === " " ? "SPACE" : ch;
  return `${tick}:${phase}:${keyTok}`;
}

function decodeAction(str) {
  const first = str.indexOf(":");
  const second = str.indexOf(":", first + 1);
  const tick = Number(str.slice(0, first));
  const phase = str.slice(first + 1, second); // "1" = keydown, "0" = keyup
  const rawKey = str.slice(second + 1);
  const char = rawKey === "SPACE" ? " " : rawKey;
  return { tick, type: phase === "1" ? "keydown" : "keyup", char };
}

/**
 * 100% All-Perfect / Full-Combo rhythm-timing TAS planner.
 * Quantizes each note.time to the closest integer fixed-dt tick.
 * At 120 Hz, max quantization error is <= 4.17 ms (vs >= 40 ms perfect window on impossible).
 */
export function buildTasPlan(beatMap, { tickRateHz = DEFAULT_TICK_RATE_HZ } = {}) {
  const actions = [];
  for (let i = 0; i < beatMap.length; i++) {
    const note = beatMap.getNote(i);
    const hitTick = Math.round((note.time * tickRateHz) / 1000);
    actions.push(encodeAction(hitTick, "1", note.key));
    actions.push(encodeAction(hitTick + 1, "0", note.key));
  }
  return actions;
}

/**
 * Noisy human-like baseline planner with seeded timing jitter & occasional typos.
 * Timing jitter spans beyond the perfect/great/good windows so some notes degrade or go stale.
 */
export function buildBaselinePlan(
  beatMap,
  windows,
  { tickRateHz = DEFAULT_TICK_RATE_HZ, seed = 0 } = {}
) {
  const rng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  const actions = [];
  const rawEvents = [];

  for (let i = 0; i < beatMap.length; i++) {
    const note = beatMap.getNote(i);
    const roll = rng();

    // ~15% chance to drop a note completely (tests stale-note timeout miss path)
    if (roll < 0.15) continue;

    // Optional wrong-key typo before the real press (~18% chance, tests onWrongKey hook)
    if (rng() < 0.18) {
      const typoTick = Math.max(0, Math.round(((note.time - windows.perfect * 0.4) * tickRateHz) / 1000));
      const typoChar = note.key === "x" ? "z" : "x";
      rawEvents.push({ tick: typoTick, order: 0, phase: "1", char: typoChar });
      rawEvents.push({ tick: typoTick + 1, order: 1, phase: "0", char: typoChar });
    }

    // Spread jitter across perfect, great, and good windows (signed)
    const u = rng() * 2 - 1;
    const jitterMs = u * (windows.good * 0.98);
    const targetMs = Math.max(0, note.time + jitterMs);
    const hitTick = Math.round((targetMs * tickRateHz) / 1000);
    rawEvents.push({ tick: hitTick, order: 2, phase: "1", char: note.key });
    rawEvents.push({ tick: hitTick + 1, order: 3, phase: "0", char: note.key });
  }

  // Sort deterministically by (tick, order, char)
  rawEvents.sort((a, b) => a.tick - b.tick || a.order - b.order || a.char.localeCompare(b.char));
  for (const e of rawEvents) {
    actions.push(encodeAction(e.tick, e.phase, e.char));
  }
  return actions;
}

/**
 * Deterministic fixed-dt simulation driving the upstream RawBus -> NormalizedBus -> BeatClockJudge.
 * Never reads wall-clock timers (performance.now / Date.now).
 */
export function simulateReplay(
  core,
  chartDef,
  beatMap,
  actions,
  { tickRateHz = DEFAULT_TICK_RATE_HZ } = {}
) {
  const windows = core.TIMING_WINDOWS[chartDef.difficulty];

  // Bucket decoded actions by integer tick
  const byTick = new Map();
  let lastActionTick = 0;
  for (const str of actions) {
    const evt = decodeAction(str);
    if (!byTick.has(evt.tick)) byTick.set(evt.tick, []);
    byTick.get(evt.tick).push(evt);
    if (evt.tick > lastActionTick) lastActionTick = evt.tick;
  }

  const lastNoteTime = beatMap.length > 0 ? beatMap.getNote(beatMap.length - 1).time : 0;
  const maxTick = Math.max(
    lastActionTick + 2,
    Math.ceil(((lastNoteTime + windows.good + 200) * tickRateHz) / 1000)
  );

  let songResults = null;
  let wrongKeyCount = 0;
  let staleCount = 0;
  let comboBreaks = 0;
  let streakThresholds = [];
  const judgmentLog = [];

  const judge = new core.BeatClockJudge(
    beatMap,
    { difficulty: chartDef.difficulty },
    {
      onHit: (event) => {
        judgmentLog.push({
          t: Number(event.timestamp.toFixed(4)),
          k: event.key,
          j: event.judgment,
          d: Number(event.delta.toFixed(4)),
          c: judge.combo,
        });
      },
      onMiss: (key, expectedKey, delta) => {
        judgmentLog.push({
          t: Number(((currentTick * 1000) / tickRateHz).toFixed(4)),
          k: key,
          j: "miss",
          d: Number(delta.toFixed(4)),
          c: 0,
        });
      },
      onWrongKey: () => {
        wrongKeyCount++;
      },
      onNoteStale: (note) => {
        staleCount++;
        judgmentLog.push({
          t: Number(((currentTick * 1000) / tickRateHz).toFixed(4)),
          k: note.key,
          j: "stale_miss",
          d: Number((((currentTick * 1000) / tickRateHz) - note.time).toFixed(4)),
          c: 0,
        });
      },
      onComboBreak: () => {
        comboBreaks++;
      },
      onStreakThreshold: (count) => {
        streakThresholds.push(count);
      },
      onSongComplete: (results) => {
        songResults = { ...results, title: chartDef.title, artist: REPO };
      },
    }
  );

  const rawBus = new core.RawBus();
  const normBus = new core.NormalizedBus(rawBus);
  judge.attach(normBus);
  normBus.start();
  judge.setStartTime(0);

  let currentTick = 0;
  for (currentTick = 0; currentTick <= maxTick; currentTick++) {
    const songTimeMs = (currentTick * 1000) / tickRateHz;
    const evts = byTick.get(currentTick);
    if (evts) {
      for (const e of evts) {
        rawBus.inject(e.char, charToKeyCode(e.char), e.type, songTimeMs);
      }
    }
    judge.tick(songTimeMs);
    if (songResults) break;
  }

  const ticks = Math.min(currentTick + 1, maxTick + 1);
  normBus.stop?.();
  judge.detach();

  const counts = judge.judgmentCounts;
  const totalNotes = beatMap.length;
  const finalScore = songResults ? songResults.score : counts.perfect * 300 + counts.great * 200 + counts.good * 100;
  const accuracy = songResults ? songResults.accuracy : 0;
  const ranking = songResults ? songResults.ranking : "F";
  const passed = songResults ? songResults.passed : false;

  const hitDeltas = judgmentLog
    .filter((j) => j.j === "perfect" || j.j === "great" || j.j === "good")
    .map((j) => Math.abs(j.d));
  const maxAbsErr = hitDeltas.length ? Math.max(...hitDeltas) : 0;
  const meanAbsErr = hitDeltas.length ? hitDeltas.reduce((a, b) => a + b, 0) / hitDeltas.length : 0;

  const canonicalPayload = {
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: chartDef.id,
    difficulty: chartDef.difficulty,
    bpm: chartDef.bpm,
    tick_rate_hz: tickRateHz,
    total_notes: totalNotes,
    ticks,
    score: finalScore,
    accuracy: Number((accuracy * 100).toFixed(4)),
    ranking,
    passed,
    combo: judge.combo,
    max_combo: judge.maxCombo,
    judgments: counts,
    wrong_key_count: wrongKeyCount,
    stale_count: staleCount,
    combo_breaks: comboBreaks,
    streak_thresholds: streakThresholds,
    judgment_log: judgmentLog,
    actions,
  };

  const hashHex = crypto
    .createHash("sha256")
    .update(JSON.stringify(canonicalPayload))
    .digest("hex");

  return {
    ticks,
    score: finalScore,
    accuracy_ratio: Number(accuracy.toFixed(6)),
    accuracy_pct: Number((accuracy * 100).toFixed(2)),
    ranking,
    passed,
    combo: judge.combo,
    max_combo: judge.maxCombo,
    total_notes: totalNotes,
    judgments: counts,
    wrong_key_count: wrongKeyCount,
    stale_count: staleCount,
    combo_breaks: comboBreaks,
    streak_thresholds: streakThresholds,
    timing: {
      max_abs_error_ms: Number(maxAbsErr.toFixed(4)),
      mean_abs_error_ms: Number(meanAbsErr.toFixed(4)),
    },
    final_pos_ms: Number(((currentTick * 1000) / tickRateHz).toFixed(2)),
    all_perfect: counts.perfect === totalNotes && counts.great === 0 && counts.good === 0 && counts.miss === 0,
    full_combo: counts.miss === 0 && judge.maxCombo === totalNotes,
    determinism_hash: `sha256:${hashHex}`,
  };
}
