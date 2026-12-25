/**
 * Headless deterministic Node.js adapter for ctbot000/rhythm-game (MIT, 1a42d2e0).
 * Imports unmodified upstream ES modules (renderSong + buildChart) and mirrors
 * js/game.js timing/hit-judgment evaluation without DOM or Web Audio.
 */
import { pathToFileURL } from 'node:url';
import path from 'node:path';

export const UPSTREAM_REPO = 'https://github.com/ctbot000/rhythm-game';
export const UPSTREAM_COMMIT = '1a42d2e082cdf3890b4fca886484973db49df0e2';
export const UPSTREAM_LICENSE = 'MIT';
export const UPSTREAM_DIR = process.env.RHYTHM_GAME_DIR || '/tmp/open-tas-ext-batch5/rhythm-game';

export const TICK_RATE_HZ = 1000;
export const LIFE_MAX = 100;
export const HOLD_TICK_GRACE = 0.12;

let _upstream = null;

export async function loadUpstream() {
  if (_upstream) return _upstream;
  const songsUrl = pathToFileURL(path.join(UPSTREAM_DIR, 'js', 'songs.js')).href;
  const chartUrl = pathToFileURL(path.join(UPSTREAM_DIR, 'js', 'chart.js')).href;
  const songsMod = await import(songsUrl);
  const chartMod = await import(chartUrl);
  _upstream = {
    SONGS: songsMod.SONGS,
    renderSong: songsMod.renderSong,
    buildChart: chartMod.buildChart,
    difficultyById: chartMod.difficultyById,
    JUDGE: chartMod.JUDGE,
    MISS_WINDOW: chartMod.MISS_WINDOW,
    judgeFor: chartMod.judgeFor,
    comboMultiplier: chartMod.comboMultiplier,
    noteValue: chartMod.noteValue,
    gradeFor: chartMod.gradeFor,
  };
  return _upstream;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function loadSongChart(songId, difficultyId) {
  const up = await loadUpstream();
  const song = up.SONGS.find((s) => s.id === songId);
  if (!song) throw new Error(`Unknown songId: ${songId}`);
  const rendered = up.renderSong(song);
  const chart = up.buildChart(song, rendered, difficultyId);
  return { song, rendered, chart };
}

export function parseActionToken(token) {
  if (typeof token !== 'string') {
    throw new Error(`Invalid action token (expected string): ${String(token)}`);
  }
  const parts = token.split(':');
  if (parts.length !== 3 || (parts[0] !== 'P' && parts[0] !== 'R')) {
    throw new Error(`Invalid action token format: ${token}`);
  }
  const lane = Number(parts[1]);
  const tick = Number(parts[2]);
  if (!Number.isInteger(lane) || lane < 0 || lane > 3) {
    throw new Error(`Invalid lane in action token: ${token}`);
  }
  if (!Number.isInteger(tick) || tick < 0) {
    throw new Error(`Invalid tick in action token: ${token}`);
  }
  return { kind: parts[0], lane, tick };
}

/**
 * Deterministic replay evaluator mirroring js/game.js (_press, _release,
 * _resolve, _completeHold, _breakHold, _registerMiss, _update, result).
 */
export async function evaluateReplay(song, chart, actionTokens, options = {}) {
  const up = await loadUpstream();
  const { JUDGE, MISS_WINDOW, judgeFor, comboMultiplier, noteValue, gradeFor } = up;
  const tickRateHz = options.tickRateHz ?? TICK_RATE_HZ;
  const noFail = Boolean(options.noFail);

  const notes = chart.notes.map((n) => ({
    t: n.t,
    lane: n.lane,
    hold: n.hold,
    part: n.part,
    state: 'idle',
    judge: null,
    error: 0,
    holdEnd: n.t + n.hold,
  }));

  let raw = 0;
  let combo = 0;
  let maxCombo = 0;
  let life = LIFE_MAX;
  const counts = { PERFECT: 0, GREAT: 0, GOOD: 0, MISS: 0 };
  let errorSum = 0;
  let errorCount = 0;
  let holdBreaks = 0;
  let holdsCompleted = 0;
  let how = 'finished';

  function registerMiss(note) {
    counts.MISS++;
    combo = 0;
    life = Math.max(0, life + JUDGE.MISS.life);
    note.judge = JUDGE.MISS;
    note.state = 'done';
  }

  function completeHold(note) {
    note.state = 'done';
    holdsCompleted++;
    raw += JUDGE.PERFECT.value * 0.5 * comboMultiplier(combo);
    life = Math.min(LIFE_MAX, life + 0.5);
  }

  function breakHold(note) {
    note.state = 'done';
    holdBreaks++;
    combo = 0;
    life = Math.max(0, life - 2.5);
  }

  function resolve(note, error) {
    const judge = judgeFor(error);
    note.judge = judge;
    note.error = error;
    if (judge === JUDGE.MISS) {
      registerMiss(note);
      return;
    }
    counts[judge.id]++;
    errorSum += error;
    errorCount++;
    raw += noteValue(judge, combo);
    combo++;
    if (combo > maxCombo) maxCombo = combo;
    life = Math.min(LIFE_MAX, life + judge.life);
    note.state = note.hold > 0 ? 'holding' : 'done';
  }

  function sweepAt(t) {
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      if (n.t - t > MISS_WINDOW) break;
      if (n.state === 'idle' && t > n.t + MISS_WINDOW) {
        registerMiss(n);
      } else if (n.state === 'holding' && t >= n.holdEnd) {
        completeHold(n);
      }
    }
    if (life <= 0 && !noFail) {
      how = 'failed';
      return true;
    }
    return false;
  }

  function press(lane, at) {
    let best = null;
    let bestErr = Infinity;
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      if (n.lane !== lane || n.state !== 'idle') continue;
      if (n.t > at + MISS_WINDOW) break;
      const err = at - n.t;
      if (Math.abs(err) > MISS_WINDOW) continue;
      if (Math.abs(err) < Math.abs(bestErr)) {
        best = n;
        bestErr = err;
      }
    }
    if (!best) return;
    resolve(best, bestErr);
  }

  function release(lane, at) {
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      if (n.lane !== lane || n.state !== 'holding') continue;
      if (at >= n.holdEnd - HOLD_TICK_GRACE) completeHold(n);
      else breakHold(n);
      return;
    }
  }

  const parsed = actionTokens
    .map(parseActionToken)
    .sort((a, b) => a.tick - b.tick || (a.kind === 'R' ? -1 : 1) - (b.kind === 'R' ? -1 : 1) || a.lane - b.lane);

  const laneHeld = [false, false, false, false];
  for (let i = 0; i < parsed.length; i++) {
    const ev = parsed[i];
    const at = ev.tick / tickRateHz;
    if (sweepAt(at)) break;
    if (ev.kind === 'P') {
      if (!laneHeld[ev.lane]) {
        laneHeld[ev.lane] = true;
        press(ev.lane, at);
      }
    } else if (ev.kind === 'R') {
      if (laneHeld[ev.lane]) {
        laneHeld[ev.lane] = false;
        release(ev.lane, at);
      }
    }
    if (life <= 0 && !noFail) {
      how = 'failed';
      break;
    }
  }

  if (how !== 'failed') {
    sweepAt(chart.duration + 1.6);
  }

  const total = chart.notes.length;
  const weighted =
    counts.PERFECT * JUDGE.PERFECT.weight +
    counts.GREAT * JUDGE.GREAT.weight +
    counts.GOOD * JUDGE.GOOD.weight;
  const accuracy = total > 0 ? (weighted / total) * 100 : 0;
  const judged = counts.PERFECT + counts.GREAT + counts.GOOD + counts.MISS;
  const fullCombo = how === 'finished' && judged === total && counts.MISS === 0 && holdBreaks === 0;
  const score = Math.max(0, Math.round((raw / chart.maxScore) * 1000000));

  return {
    how,
    songId: song.id,
    songTitle: song.title,
    difficulty: chart.difficulty,
    bpm: chart.bpm,
    durationSec: Number(chart.duration.toFixed(6)),
    score,
    rawScore: Number(raw.toFixed(6)),
    maxRawScore: Number(chart.maxScore.toFixed(6)),
    accuracy: Number(accuracy.toFixed(6)),
    grade: gradeFor(accuracy).letter,
    counts: { ...counts },
    maxCombo,
    holdBreaks,
    holdsCompleted,
    totalHolds: chart.stats.holds,
    totalNotes: total,
    judgedNotes: judged,
    meanErrorMs: Number((errorCount ? (errorSum / errorCount) * 1000 : 0).toFixed(4)),
    life: Number(life.toFixed(4)),
    fullCombo,
    allPerfect: fullCombo && counts.GREAT === 0 && counts.GOOD === 0,
    actionsProcessed: parsed.length,
  };
}

/**
 * Perfect/auto-play solver: emits exact-tick presses and releases for all notes.
 */
export function planPerfectAutoPlayActions(chart, tickRateHz = TICK_RATE_HZ) {
  const events = [];
  for (const n of chart.notes) {
    const pressTick = Math.round(n.t * tickRateHz);
    events.push({ kind: 'P', lane: n.lane, tick: pressTick });
    const releaseTick = n.hold > 0
      ? Math.round((n.t + n.hold) * tickRateHz)
      : pressTick + 20;
    events.push({ kind: 'R', lane: n.lane, tick: releaseTick });
  }
  events.sort((a, b) => a.tick - b.tick || (a.kind === 'R' ? -1 : 1) - (b.kind === 'R' ? -1 : 1) || a.lane - b.lane);
  return events.map((e) => `${e.kind}:${e.lane}:${e.tick}`);
}

/**
 * Deterministic suboptimal baseline (seeded Mulberry32) with human-like timing
 * jitter (up to ~130ms), occasional dropped notes, and occasional early hold
 * releases so it cleanly separates from the perfect/auto-play solver.
 */
export function planBaselineActions(chart, seed = 42, tickRateHz = TICK_RATE_HZ) {
  const rng = mulberry32(seed);
  const events = [];
  for (const n of chart.notes) {
    // 6% chance to drop a note completely
    if (rng() < 0.06) continue;
    // Uniform-ish sum jitter centered near +18ms (slightly late human bias)
    const jitterSec = ((rng() + rng()) / 2 - 0.5) * 0.22 + 0.018;
    const pressTick = Math.max(0, Math.round((n.t + jitterSec) * tickRateHz));
    let releaseTick;
    if (n.hold > 0) {
      const earlyBreak = rng() < 0.25;
      const holdDur = earlyBreak ? Math.max(0.05, n.hold * 0.45) : n.hold;
      releaseTick = Math.round((n.t + jitterSec + holdDur) * tickRateHz);
    } else {
      releaseTick = pressTick + 20;
    }
    events.push({ kind: 'P', lane: n.lane, tick: pressTick });
    events.push({ kind: 'R', lane: n.lane, tick: Math.max(pressTick + 1, releaseTick) });
  }
  events.sort((a, b) => a.tick - b.tick || (a.kind === 'R' ? -1 : 1) - (b.kind === 'R' ? -1 : 1) || a.lane - b.lane);
  return events.map((e) => `${e.kind}:${e.lane}:${e.tick}`);
}
