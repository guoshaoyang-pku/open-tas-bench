import crypto from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const GAME_ID = "ext_js_rockstar_hero";
export const REPO_URL = "https://github.com/stevederico/rockstar-hero";
export const COMMIT_SHA = "9d4fc1f1291d9a89daa6e8ad5abf41aa632fec90";
export const DEFAULT_TICK_RATE_HZ = 120;
export const DEFAULT_REPO_ROOT =
  process.env.ROCKSTAR_HERO_ROOT ||
  "/tmp/open-tas-ext-batch32/stevederico_rockstar-hero";

const LANE_COUNT = 5;

function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

let cachedMods = null;
export async function loadGameModules(repoRoot = DEFAULT_REPO_ROOT) {
  if (cachedMods && cachedMods.repoRoot === repoRoot) return cachedMods;
  const gameDir = path.join(repoRoot, "src", "game");
  const [songsMod, chartMod, judgeMod, scoringMod, timingMod, typesMod] =
    await Promise.all([
      import(pathToFileURL(path.join(gameDir, "songs", "index.ts")).href),
      import(pathToFileURL(path.join(gameDir, "chart.ts")).href),
      import(pathToFileURL(path.join(gameDir, "judge.ts")).href),
      import(pathToFileURL(path.join(gameDir, "scoring.ts")).href),
      import(pathToFileURL(path.join(gameDir, "timing.ts")).href),
      import(pathToFileURL(path.join(gameDir, "types.ts")).href),
    ]);
  cachedMods = {
    repoRoot,
    ...songsMod,
    ...chartMod,
    ...judgeMod,
    ...scoringMod,
    ...timingMod,
    ...typesMod,
  };
  return cachedMods;
}

export async function getChart(songId, difficulty, repoRoot = DEFAULT_REPO_ROOT) {
  const mods = await loadGameModules(repoRoot);
  const song = mods.findSong(songId);
  if (!song) throw new Error(`Unknown songId: ${songId}`);
  const chart = mods.buildChart(song, difficulty);
  return { song, chart, mods };
}

/**
 * Action format:
 *   ["P", tick, lane]  - press lane 0..4 at t = tick / tickRateHz
 *   ["R", tick, lane]  - release lane 0..4 at t = tick / tickRateHz
 *   ["S", tick]        - activate Surge at t = tick / tickRateHz
 *
 * Strictly replays actions on a fixed-timestep discrete clock against the
 * unmodified upstream Judge and ScoreKeeper classes.
 */
export function replayChartSync(chart, mods, actions, tickRateHz = DEFAULT_TICK_RATE_HZ) {
  const dt = 1 / tickRateHz;
  const totalTicks = Math.ceil((chart.duration + 0.05) * tickRateHz);

  const byTick = new Map();
  for (let i = 0; i < actions.length; i += 1) {
    const act = actions[i];
    const tick = act[1];
    if (!Number.isInteger(tick) || tick < 0 || tick > totalTicks) {
      throw new Error(`Invalid action tick at index ${i}: ${JSON.stringify(act)}`);
    }
    let list = byTick.get(tick);
    if (!list) {
      list = [];
      byTick.set(tick, list);
    }
    list.push(act);
  }

  const judge = new mods.Judge(chart.notes);
  const score = new mods.ScoreKeeper(chart);
  const pressed = Array.from({ length: LANE_COUNT }, () => false);

  let strays = 0;
  let holdsCompleted = 0;
  let holdsDropped = 0;
  let surgeActivations = 0;
  let surgeTicksActive = 0;
  let phraseCompletions = 0;
  let wastedSurgeEvents = 0;
  let failed = false;
  let failedAtTick = null;
  let maxAbsOffsetMs = 0;
  let sumAbsOffsetMs = 0;
  let hitEvents = 0;

  const firstNote = chart.notes[0];

  function handleEvents(events) {
    for (let i = 0; i < events.length; i += 1) {
      const ev = events[i];
      if (ev.kind === "hit") {
        const absMs = Math.abs(ev.offset) * 1000;
        if (absMs > maxAbsOffsetMs) maxAbsOffsetMs = absMs;
        sumAbsOffsetMs += absMs;
        hitEvents += 1;
      } else if (ev.kind === "stray") {
        strays += 1;
      } else if (ev.kind === "holdEnd") {
        if (ev.completed) holdsCompleted += 1;
        else holdsDropped += 1;
      }
      const prevSurge = score.surge;
      const fb = score.apply(ev);
      if (fb.phraseCompleted) {
        phraseCompletions += 1;
        if (prevSurge + mods.SURGE_PER_PHRASE > 1.0 + 1e-9) {
          wastedSurgeEvents += 1;
        }
      }
    }
  }

  let finishedAtTick = totalTicks;
  for (let tick = 0; tick <= totalTicks; tick += 1) {
    const t = tick / tickRateHz;
    const list = byTick.get(tick);
    if (list) {
      // Deterministic order within the same tick: R -> P -> S
      // Release before Press allows immediate re-press on the same lane without overlap.
      for (const act of list) {
        if (act[0] === "R") {
          const lane = act[2];
          if (pressed[lane]) {
            pressed[lane] = false;
            handleEvents(judge.release(lane, t));
          }
        }
      }
      for (const act of list) {
        if (act[0] === "P") {
          const lane = act[2];
          if (!pressed[lane]) {
            pressed[lane] = true;
            const isWarmup = firstNote !== undefined && t < firstNote.time - mods.HIT_WINDOWS.good;
            if (!isWarmup) {
              handleEvents(judge.press(lane, t));
            }
          }
        }
      }
      for (const act of list) {
        if (act[0] === "S") {
          if (score.activateSurge()) {
            surgeActivations += 1;
          }
        }
      }
    }

    handleEvents(judge.advance(t));
    if (score.isSurgeActive) surgeTicksActive += 1;
    score.tick(dt);

    if (score.isFailed) {
      failed = true;
      failedAtTick = tick;
      finishedAtTick = tick;
      break;
    }
    if (t >= chart.duration) {
      finishedAtTick = tick;
      break;
    }
  }

  // Release any lingering lanes at song end
  const endTime = finishedAtTick / tickRateHz;
  for (let lane = 0; lane < LANE_COUNT; lane += 1) {
    if (pressed[lane]) {
      pressed[lane] = false;
      handleEvents(judge.release(lane, endTime));
    }
  }

  const totalNotes = chart.notes.length;
  const perfect = score.counts.perfect;
  const great = score.counts.great;
  const good = score.counts.good;
  const miss = score.counts.miss;
  const hits = perfect + great + good;
  const finalScore = Number(score.score.toFixed(4));
  const starPoints = Number(score.starPoints.toFixed(4));
  const maxStarPoints = Number(score.maxStarPoints.toFixed(4));
  const accuracyPct = totalNotes > 0 ? Number(((hits / totalNotes) * 100).toFixed(4)) : 0;
  const perfectPct = totalNotes > 0 ? Number(((perfect / totalNotes) * 100).toFixed(4)) : 0;
  const meanAbsOffsetMs = hitEvents > 0 ? Number((sumAbsOffsetMs / hitEvents).toFixed(4)) : 0;
  const maxAbsOffsetRounded = Number(maxAbsOffsetMs.toFixed(4));

  const actionsJson = JSON.stringify(actions);
  const actionsSha256 = sha256(actionsJson);

  const hashPayload = {
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    song_id: chart.songId,
    difficulty: chart.difficulty,
    tick_rate_hz: tickRateHz,
    total_ticks: finishedAtTick,
    actions_sha256: actionsSha256,
    final_score: finalScore,
    star_points: starPoints,
    counts: { perfect, great, good, miss },
    strays,
    holds_completed: holdsCompleted,
    holds_dropped: holdsDropped,
    max_combo: score.maxCombo,
    stars: score.stars,
    surge_activations: surgeActivations,
    surge_ticks_active: surgeTicksActive,
    phrase_completions: phraseCompletions,
    crowd_final: Number(score.crowd.toFixed(6)),
    failed,
  };
  const determinismHash = sha256(JSON.stringify(hashPayload));

  return {
    songId: chart.songId,
    difficulty: chart.difficulty,
    tickRateHz,
    totalTicks: finishedAtTick,
    finalScore,
    starPoints,
    maxStarPoints,
    totalNotes,
    hits,
    counts: { perfect, great, good, miss },
    strays,
    holdsCompleted,
    holdsDropped,
    maxCombo: score.maxCombo,
    accuracyPct,
    perfectPct,
    stars: score.stars,
    cleared: !failed,
    failed,
    failedAtTick,
    fullCombo: score.isFullCombo,
    allPerfect: totalNotes > 0 && perfect === totalNotes && strays === 0 && !failed,
    surgeActivations,
    surgeTicksActive,
    phraseCompletions,
    wastedSurgeEvents,
    maxAbsOffsetMs: maxAbsOffsetRounded,
    meanAbsOffsetMs,
    crowdFinal: Number(score.crowd.toFixed(6)),
    actionsCount: actions.length,
    actionsSha256,
    determinismHash,
  };
}
