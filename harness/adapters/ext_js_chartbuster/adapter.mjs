// Headless deterministic adapter for mxthevs/chartbuster (SHA c79b8b3ffefe6ecc4c18924a55e142c7e9551686)
// Drives upstream unmodified src/game/{rules,run,scoring}.js and strum-lang/src/strum.js
// with a synthetic monotonic clock (no wall-clock, no DOM, no Web Audio, no RNG).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const COMMIT_SHA = "c79b8b3ffefe6ecc4c18924a55e142c7e9551686";
export const TICK_RATE_HZ = 1000;
export const DEFAULT_UPSTREAM_DIR = "/tmp/open-tas-ext-batch22/chartbuster";

export async function loadUpstream(upstreamDir = DEFAULT_UPSTREAM_DIR) {
  const strumMod = await import(path.join(upstreamDir, "strum-lang/src/strum.js"));
  const runMod = await import(path.join(upstreamDir, "src/game/run.js"));
  const rulesMod = await import(path.join(upstreamDir, "src/game/rules.js"));
  const scoringMod = await import(path.join(upstreamDir, "src/game/scoring.js"));
  return {
    Strum: strumMod.Strum,
    Run: runMod.Run,
    RULES: rulesMod.RULES,
    fullScore: scoringMod.fullScore,
    summarize: scoringMod.summarize,
    upstreamDir,
  };
}

export function loadSongAndChart(upstream, songId, levelIndex = 3) {
  const srcPath = path.join(upstream.upstreamDir, "songs", `${songId}.strum`);
  const src = fs.readFileSync(srcPath, "utf8");
  const song = upstream.Strum.compile(src);
  const notes = upstream.Strum.chart(song, levelIndex);
  const levelName = upstream.Strum.LEVELS[levelIndex].name;
  return { songId, levelIndex, levelName, song, notes };
}

/**
 * Parse compact action token:
 *   "T:<lane>:<tick_ms>" -> tap(lane, t)
 *   "R:<lane>:<tick_ms>" -> release(lane, t)
 *   "S:<tick_ms>"        -> startPower()
 */
function parseAction(token) {
  const parts = token.split(":");
  const kind = parts[0];
  if (kind === "S") {
    return { kind, lane: -1, tick: Number(parts[1]), token };
  }
  return { kind, lane: Number(parts[1]), tick: Number(parts[2]), token };
}

const ACTION_ORDER = { R: 0, T: 1, S: 2 };

export function sortActions(tokens) {
  return [...tokens].sort((a, b) => {
    const pa = parseAction(a);
    const pb = parseAction(b);
    if (pa.tick !== pb.tick) return pa.tick - pb.tick;
    if (ACTION_ORDER[pa.kind] !== ACTION_ORDER[pb.kind]) {
      return ACTION_ORDER[pa.kind] - ACTION_ORDER[pb.kind];
    }
    return pa.lane - pb.lane;
  });
}

/**
 * Replay an action token stream through upstream Run with synthetic monotonic clock.
 */
export function runReplay(upstream, chartData, actionTokens, options = {}) {
  const { Run, RULES, summarize } = upstream;
  const { song, notes } = chartData;
  const fail = options.fail ?? true;
  const actions = sortActions(actionTokens);
  const parsed = actions.map(parseAction);

  const judgments = { sharp: 0, early: 0, late: 0, missed: 0 };
  let powerActivations = 0;
  let phrasesCompleted = 0;
  let soundClanks = 0;

  const sound = {
    duck() {},
    clank() { soundClanks++; },
    swell() {},
    thunder() {},
    stop() {},
  };
  const effects = {
    hit(_note, kind) { judgments[kind]++; },
    stray() {},
    phrase() { phrasesCompleted++; },
    power() { powerActivations++; },
  };

  const run = new Run({
    song,
    notes,
    options: { bot: false, fail },
    sound,
    effects,
  });

  const endTick = Math.ceil((song.length + RULES.afterSong) * TICK_RATE_HZ) + 1;
  let ai = 0;
  let ticksElapsed = 0;
  let stoppedEarly = false;

  for (let tick = 0; tick <= endTick; tick++) {
    const t = tick / TICK_RATE_HZ;
    const dt = tick === 0 ? 0 : 1 / TICK_RATE_HZ;
    run.advance(t, dt);
    ticksElapsed = tick;

    if (run.failed) {
      stoppedEarly = true;
      break;
    }

    while (ai < parsed.length && parsed[ai].tick === tick) {
      const act = parsed[ai++];
      if (act.kind === "T") {
        run.tap(act.lane, t);
      } else if (act.kind === "R") {
        run.release(act.lane, t);
      } else if (act.kind === "S") {
        run.startPower();
      }
    }

    if (run.isOver(t)) break;
  }

  // Count remaining missed notes explicitly
  let missed = 0;
  for (const n of run.notes) {
    if (n.result === "missed") missed++;
  }
  judgments.missed = missed;

  const endProgress = Math.min(1, (ticksElapsed / TICK_RATE_HZ) / song.length);
  const summary = summarize(run, endProgress);
  const totalNotes = notes.length;
  const hitAccuracyPct = totalNotes > 0 ? (summary.hits / totalNotes) * 100 : 0;
  const sharpAccuracyPct = totalNotes > 0 ? (summary.sharp / totalNotes) * 100 : 0;
  const fullCombo = summary.hits === totalNotes && summary.best === totalNotes &&
    summary.extra.early === 0 && summary.extra.late === 0 && summary.extra.none === 0 && !summary.failed;
  const allPerfect = fullCombo && summary.sharp === totalNotes;

  const canonicalPayload = {
    game_id: "ext_js_chartbuster",
    commit_sha: COMMIT_SHA,
    song_id: chartData.songId,
    level: chartData.levelName,
    tick_rate_hz: TICK_RATE_HZ,
    ticks_elapsed: ticksElapsed,
    stopped_early: stoppedEarly,
    final_score: summary.score,
    raw_score: Number(run.score.toFixed(6)),
    full_score_no_power: Number(run.fullScore.toFixed(6)),
    score_ratio: Number((run.score / run.fullScore).toFixed(6)),
    hits: summary.hits,
    total_notes: totalNotes,
    best_streak: summary.best,
    stars: summary.stars,
    failed: summary.failed,
    judgments,
    strays: summary.extra,
    median_error_ms: Number(summary.median.toFixed(4)),
    power_activations: powerActivations,
    phrases_completed: phrasesCompleted,
    sound_clanks: soundClanks,
    hit_accuracy_pct: Number(hitAccuracyPct.toFixed(4)),
    sharp_accuracy_pct: Number(sharpAccuracyPct.toFixed(4)),
    full_combo: fullCombo,
    all_perfect: allPerfect,
    actions,
  };

  const hash = crypto
    .createHash("sha256")
    .update(JSON.stringify(canonicalPayload))
    .digest("hex");

  return {
    ...canonicalPayload,
    determinism_hash: `sha256:${hash}`,
  };
}

/**
 * Generate tap/release tokens for every note at a given offset (ms).
 */
export function buildNoteActions(notes, offsetMs = 0, powerTicks = []) {
  const tokens = [];
  for (const n of notes) {
    const tapTick = Math.max(0, Math.round(n.t * TICK_RATE_HZ) + offsetMs);
    tokens.push(`T:${n.lane}:${tapTick}`);
    if (n.len > 0) {
      const relTick = Math.max(tapTick + 1, Math.ceil((n.t + n.len) * TICK_RATE_HZ) + offsetMs);
      tokens.push(`R:${n.lane}:${relTick}`);
    }
  }
  for (const st of powerTicks) {
    tokens.push(`S:${st}`);
  }
  return sortActions(tokens);
}

/**
 * Find the exact phrase completion ticks for a chart (assuming all notes hit).
 */
export function getPhraseCompletionTicks(notes) {
  const counts = new Map();
  const lastTick = new Map();
  for (const n of notes) {
    if (n.star < 0) continue;
    counts.set(n.star, (counts.get(n.star) ?? 0) + 1);
    const t = Math.round(n.t * TICK_RATE_HZ);
    lastTick.set(n.star, Math.max(lastTick.get(n.star) ?? 0, t));
  }
  return [...lastTick.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([phrase, tick]) => ({ phrase, tick, notes: counts.get(phrase) }));
}
