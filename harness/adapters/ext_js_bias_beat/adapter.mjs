import crypto from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);

export const GAME_ID = "ext_js_bias_beat";
export const REPO = "Cliftan/bias-beat";
export const COMMIT_SHA = "55dbc58f1b445182fcd3782d0f2e3ec323d0a9dd";
export const LICENSE = "MIT";
export const DEFAULT_TICK_RATE_HZ = 120;
export const UPSTREAM_ROOT =
  process.env.BIAS_BEAT_ROOT ||
  "/tmp/open-tas-ext-batch25/bias-beat/bias-beat-main";

const logic = require(path.join(UPSTREAM_ROOT, "src/core/logic.js"));
const tutorials = require(path.join(UPSTREAM_ROOT, "src/core/tutorials.js"));

export { logic, tutorials };

export const CHART_DEFS = [
  { id: "tutorial-1", kind: "tutorial", seed: 0 },
  { id: "tutorial-2", kind: "tutorial", seed: 0 },
  { id: "tutorial-3", kind: "tutorial", seed: 0 },
  {
    id: "autochart_4k_s42",
    kind: "autochart",
    seed: 42,
    opts: {
      bpm: 140,
      offsetMs: 0,
      durationMs: 30000,
      keys: 4,
      density: 0.75,
      seed: 42,
      profile: "drop",
    },
  },
];

export function loadChart(chartId) {
  const def = CHART_DEFS.find((c) => c.id === chartId);
  if (!def) throw new Error(`Unknown chartId: ${chartId}`);

  let map;
  if (def.kind === "tutorial") {
    const found = tutorials.tutorialMaps().find((m) => m.id === def.id);
    if (!found) throw new Error(`Tutorial map not found: ${def.id}`);
    map = found;
  } else {
    const notes = logic.autoChart(def.opts);
    map = {
      id: def.id,
      title: `AutoChart 4K (${def.opts.bpm} BPM, ${def.opts.profile}, seed ${def.seed})`,
      artist: "Bias Beat AutoChart",
      difficultyName: "Encore",
      keys: def.opts.keys,
      bpm: def.opts.bpm,
      offsetMs: def.opts.offsetMs,
      durationMs: def.opts.durationMs,
      notes,
      source: "autochart",
    };
  }

  const errors = logic.validateChart(map);
  if (errors.length > 0) {
    throw new Error(`Invalid chart ${chartId}: ${errors.join("; ")}`);
  }
  const diff = logic.difficulty(map);
  return {
    def,
    map: {
      ...map,
      notes: logic.sortNotes(map.notes),
    },
    difficulty: diff,
  };
}

/**
 * Parse sparse canonical action tokens "<tick>:<lane>:<1|0>"
 */
export function parseActions(actions) {
  const events = [];
  for (const tok of actions) {
    const [tStr, lStr, sStr] = String(tok).split(":");
    events.push({
      tick: Number(tStr),
      lane: Number(lStr),
      down: Number(sStr) === 1,
    });
  }
  events.sort((a, b) => a.tick - b.tick || a.lane - b.lane || Number(a.down) - Number(b.down));
  return events;
}

/**
 * Solve optimal 100% Marvelous-perfect Full Combo / All Perfect action plan.
 * Places every keydown on the nearest fixed-dt tick (|err| <= 1000/(2*hz) ms)
 * and holds every long note until ceil(endTime * hz / 1000).
 */
export function buildTasPlan(map, { tickRateHz = DEFAULT_TICK_RATE_HZ } = {}) {
  const events = [];
  const nextNoteByLane = new Map();
  const byLane = Array.from({ length: map.keys }, () => []);
  for (const n of map.notes) byLane[n.lane].push(n);

  for (let lane = 0; lane < map.keys; lane++) {
    const list = byLane[lane];
    for (let i = 0; i < list.length; i++) {
      const n = list[i];
      const next = list[i + 1] || null;
      const pressTick = Math.max(0, Math.round((n.time * tickRateHz) / 1000));
      let releaseTick;
      if (n.endTime != null) {
        releaseTick = Math.ceil((n.endTime * tickRateHz) / 1000);
        // Ensure at least 1 tick gap before next same-lane press
        if (next) {
          const nextPressTick = Math.max(0, Math.round((next.time * tickRateHz) / 1000));
          releaseTick = Math.min(releaseTick, Math.max(pressTick + 1, nextPressTick - 1));
        }
      } else {
        releaseTick = pressTick + 1;
        if (next) {
          const nextPressTick = Math.max(0, Math.round((next.time * tickRateHz) / 1000));
          if (releaseTick > nextPressTick) releaseTick = nextPressTick;
        }
      }
      events.push({ tick: pressTick, lane, down: true });
      events.push({ tick: releaseTick, lane, down: false });
      nextNoteByLane.set(lane, n);
    }
  }

  // Release before press on identical tick, then lane order
  events.sort((a, b) => a.tick - b.tick || a.lane - b.lane || Number(a.down) - Number(b.down));
  return events.map((e) => `${e.tick}:${e.lane}:${e.down ? 1 : 0}`);
}

/**
 * Deterministic human-like noisy baseline using upstream mulberry32 PRNG.
 * Adds timing jitter (mostly Good/Great/Perfect, occasional Bad/Miss) and
 * occasionally releases holds early so TAS vs baseline delta is clear.
 */
export function buildBaselinePlan(
  map,
  { tickRateHz = DEFAULT_TICK_RATE_HZ, seed = 1337, maxJitterMs = 115 } = {}
) {
  const rng = logic.mulberry32(seed);
  const events = [];
  const byLane = Array.from({ length: map.keys }, () => []);
  for (const n of map.notes) byLane[n.lane].push(n);

  for (let lane = 0; lane < map.keys; lane++) {
    const list = byLane[lane];
    for (let i = 0; i < list.length; i++) {
      const n = list[i];
      const next = list[i + 1] || null;
      // Triangular-ish jitter in [-maxJitterMs, +maxJitterMs]
      const jitterMs = (rng() + rng() - 1) * maxJitterMs;
      // ~8% chance to drop a note completely (miss)
      if (rng() < 0.08) continue;
      const pressMs = Math.max(0, n.time + jitterMs);
      const pressTick = Math.max(0, Math.round((pressMs * tickRateHz) / 1000));
      let releaseTick;
      if (n.endTime != null) {
        // ~20% chance to release hold early (hold break)
        const earlyDrop = rng() < 0.2 ? 220 : 0;
        const relMs = Math.max(pressMs + 20, n.endTime - earlyDrop);
        releaseTick = Math.ceil((relMs * tickRateHz) / 1000);
      } else {
        releaseTick = pressTick + 1;
      }
      if (next) {
        const nextTick = Math.max(0, Math.round((next.time * tickRateHz) / 1000));
        if (releaseTick > nextTick) releaseTick = Math.max(pressTick + 1, nextTick - 1);
      }
      events.push({ tick: pressTick, lane, down: true });
      events.push({ tick: releaseTick, lane, down: false });
    }
  }

  events.sort((a, b) => a.tick - b.tick || a.lane - b.lane || Number(a.down) - Number(b.down));
  return events.map((e) => `${e.tick}:${e.lane}:${e.down ? 1 : 0}`);
}

/**
 * Headless fixed-dt simulation mirroring src/renderer/game.js exactly.
 */
export function simulateReplay(
  map,
  actions,
  { tickRateHz = DEFAULT_TICK_RATE_HZ, noFail = true } = {}
) {
  const dtMs = 1000 / tickRateHz;
  const events = parseActions(actions);
  const notes = map.notes.map((n) => ({
    time: n.time,
    lane: n.lane,
    endTime: n.endTime != null ? n.endTime : null,
    judged: false,
    holdState: null,
    holdTicks: 0,
  }));

  const counts = {};
  for (const j of logic.JUDGEMENTS) counts[j.name] = 0;

  let combo = 0;
  let maxCombo = 0;
  let score = 0;
  let health = 100;
  let finished = false;
  let failed = false;
  let holdBreaks = 0;
  let holdsCompleted = 0;
  let holdsMissed = 0;
  let totalHoldTicks = 0;
  let maxAbsErrorMs = 0;
  let sumAbsErrorMs = 0;
  let errorCount = 0;
  const keysDown = new Set();

  function applyJudgement(j, errorMs) {
    counts[j.name]++;
    if (errorMs != null) {
      const a = Math.abs(errorMs);
      if (a > maxAbsErrorMs) maxAbsErrorMs = a;
      sumAbsErrorMs += a;
      errorCount++;
    }
    if (j.name === "Miss" || j.name === "Bad") {
      combo = 0;
    } else {
      combo++;
      if (combo > maxCombo) maxCombo = combo;
      score += Math.round(j.weight * 1000 * (1 + Math.min(combo, 500) / 500));
    }
    health = logic.clamp(health + j.health, 0, 100);
    if (health <= 0 && !noFail && !finished) {
      finished = true;
      failed = true;
    }
  }

  function handleKeyDown(lane, pos) {
    if (keysDown.has(lane)) return;
    keysDown.add(lane);
    let best = null;
    let bestErr = Infinity;
    for (const n of notes) {
      if (n.lane !== lane || n.judged) continue;
      const err = pos - n.time;
      if (Math.abs(err) < Math.abs(bestErr) && Math.abs(err) <= logic.HIT_WINDOW_MS) {
        best = n;
        bestErr = err;
      }
      if (n.time - pos > logic.HIT_WINDOW_MS) break;
    }
    if (!best) return;
    best.judged = true;
    if (best.endTime != null) best.holdState = "holding";
    applyJudgement(logic.judge(bestErr), Math.round(bestErr));
  }

  function handleKeyUp(lane, pos) {
    if (!keysDown.has(lane)) return;
    keysDown.delete(lane);
    for (const n of notes) {
      if (n.lane === lane && n.holdState === "holding") {
        if (pos < n.endTime - 120) {
          n.holdState = "broken";
          holdBreaks++;
          combo = 0;
          health = logic.clamp(health - 4, 0, 100);
          if (health <= 0 && !noFail && !finished) {
            finished = true;
            failed = true;
          }
        }
      }
    }
  }

  const lastNoteEnd = notes.length
    ? Math.max(...notes.map((n) => (n.endTime != null ? n.endTime : n.time)))
    : 0;
  const endPosMs = Math.max(map.durationMs || 0, lastNoteEnd) + 900;
  const maxTick = Math.ceil(endPosMs / dtMs) + 2;

  let evIdx = 0;
  let ticksRun = 0;
  let finalPosMs = 0;

  for (let tick = 0; tick <= maxTick && !finished; tick++) {
    const pos = tick * dtMs;
    finalPosMs = pos;
    ticksRun = tick + 1;

    while (evIdx < events.length && events[evIdx].tick === tick) {
      const ev = events[evIdx++];
      if (ev.down) handleKeyDown(ev.lane, pos);
      else handleKeyUp(ev.lane, pos);
      if (finished) break;
    }
    if (finished) break;

    for (const n of notes) {
      if (n.time - pos > logic.HIT_WINDOW_MS && n.holdState !== "holding") break;
      if (!n.judged && pos - n.time > logic.HIT_WINDOW_MS) {
        n.judged = true;
        if (n.endTime != null) {
          n.holdState = "missed";
          holdsMissed++;
        }
        applyJudgement(logic.JUDGEMENTS[logic.JUDGEMENTS.length - 1], null);
        if (finished) break;
      }
      if (n.holdState === "holding") {
        const laneHeld = keysDown.has(n.lane);
        if (pos >= n.endTime) {
          n.holdState = laneHeld || pos - n.endTime < 150 ? "complete" : "broken";
          if (n.holdState === "complete") {
            holdsCompleted++;
            combo++;
            if (combo > maxCombo) maxCombo = combo;
            score += 500;
            health = logic.clamp(health + 1, 0, 100);
          } else {
            holdBreaks++;
          }
        } else if (laneHeld) {
          const ticks = Math.floor((pos - n.time) / 120);
          if (ticks > n.holdTicks) {
            score += 30 * (ticks - n.holdTicks);
            totalHoldTicks += ticks - n.holdTicks;
            n.holdTicks = ticks;
          }
        }
      }
    }

    if (!finished && pos > endPosMs) {
      finished = true;
    }
  }

  const accRaw = logic.accuracy(counts);
  const acc = Math.round(accRaw * 100) / 100;
  const grade = logic.grade(accRaw, counts.Miss);
  const totalNotes = notes.length;
  const totalHolds = notes.filter((n) => n.endTime != null).length;
  const meanAbsErrorMs = errorCount > 0 ? Math.round((sumAbsErrorMs / errorCount) * 100) / 100 : 0;

  const statePayload = {
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: map.id,
    tick_rate_hz: tickRateHz,
    keys: map.keys,
    total_notes: totalNotes,
    total_holds: totalHolds,
    score,
    accuracy: acc,
    grade,
    combo,
    max_combo: maxCombo,
    counts,
    hold_stats: {
      completed: holdsCompleted,
      broken: holdBreaks,
      missed: holdsMissed,
      ticks: totalHoldTicks,
    },
    timing: {
      max_abs_error_ms: maxAbsErrorMs,
      mean_abs_error_ms: meanAbsErrorMs,
    },
    final_health: Math.round(health * 100) / 100,
    ticks: ticksRun,
    final_pos_ms: Math.round(finalPosMs * 100) / 100,
    finished,
    failed,
    actions,
  };

  const hash = crypto
    .createHash("sha256")
    .update(JSON.stringify(statePayload))
    .digest("hex");

  return {
    ...statePayload,
    determinism_hash: `sha256:${hash}`,
  };
}
