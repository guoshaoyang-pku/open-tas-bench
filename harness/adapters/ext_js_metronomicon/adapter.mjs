// Headless deterministic TRUE-TAS adapter for MarcoZorn/Metronomicon
// Commit: ae95130a5608338929931b72e5b5dc60ad054705 (MIT License)
// Drives the repo's real js/timing.js and js/level.js with a synthetic monotonic clock.

import crypto from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const COMMIT_SHA = "ae95130a5608338929931b72e5b5dc60ad054705";
export const GAME_ID = "ext_js_metronomicon";
export const DEFAULT_SEED = 1234;
export const TICK_RATE_HZ = 1000;

const DEFAULT_SRC_DIR = process.env.METRONOMICON_DIR || "/tmp/open-tas-ext-batch23/src/MarcoZorn__Metronomicon";

const timingMod = await import(pathToFileURL(path.join(DEFAULT_SRC_DIR, "js/timing.js")).href);
const levelMod = await import(pathToFileURL(path.join(DEFAULT_SRC_DIR, "js/level.js")).href);

export const { beatToTime, timeToBeat, nearestBeat, judge, PERFECT, GOOD } = timingMod;
export const { LEVEL } = levelMod;

// Exact direction mapping matching js/game.js
// Object.values(DIRS)[Math.floor(rand() * 4) * 2] => U, D, L, R
export const DIR_LIST = [
  ["U", 0, -1],
  ["D", 0, 1],
  ["L", -1, 0],
  ["R", 1, 0],
];

export const DIR_MAP = {
  U: [0, -1],
  D: [0, 1],
  L: [-1, 0],
  R: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};

const ENEMY_DEF = {
  bat: { hp: 1, pts: 100 },
  skeleton: { hp: 2, pts: 250 },
  slime: { hp: 1, pts: 150 },
};

const MAX_HP = 5;

// Exact mulberry32 PRNG from js/game.js
export function makeRng(seed = DEFAULT_SEED) {
  let s = seed | 0;
  return () => {
    s |= 0;
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createSim(L = LEVEL, seed = DEFAULT_SEED) {
  const bpm = L.bpm;
  const base = L.offset || 0;
  const grid = L.map.map((r) => [...r]);
  let player = { x: 0, y: 0, hp: MAX_HP };
  let exit = { x: 0, y: 0 };

  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      if (grid[y][x] === "P") {
        player = { x, y, hp: MAX_HP };
        grid[y][x] = ".";
      } else if (grid[y][x] === "E") {
        exit = { x, y };
      }
    }
  }

  let rngState = seed | 0;
  const rand = () => {
    rngState |= 0;
    rngState = (rngState + 0x6D2B79F5) | 0;
    let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  let enemies = [];
  const counts = { Perfect: 0, Good: 0, Miss: 0 };
  let nextTick = 0;
  let beat = -1;
  let lastActed = -1;
  let started = false;
  let combo = 0;
  let maxCombo = 0;
  let skippedBeats = 0;
  let score = 0;
  let kills = 0;
  let damageTaken = 0;
  let over = false;
  let won = false;
  let endReason = "";
  let clearBeat = null;
  let totalAbsDeltaMs = 0;
  let maxAbsDeltaMs = 0;
  let clockMs = 0;
  const trace = [];

  const spikesUp = () => (beat + 1) % 2 === 0;
  const gateOpen = () => (beat + 1) % 4 < 2;
  const exitOpen = () => beat + 1 >= L.exitBeat;
  const tile = (x, y) => grid[y]?.[x] ?? "#";
  const enemyAt = (x, y) => enemies.find((e) => e.x === x && e.y === y);
  const solid = (x, y) => tile(x, y) === "#" || (tile(x, y) === "|" && !gateOpen());
  const mult = () => 1 + Math.min(3, Math.floor(combo / 8));

  function end(didWin, msg) {
    if (over) return;
    over = true;
    won = didWin;
    endReason = msg;
    if (didWin) {
      clearBeat = lastActed;
      score += 2000 + player.hp * 500;
    }
  }

  function hurt(why) {
    player.hp--;
    damageTaken++;
    combo = 0;
    trace.push(`H:${beat}:${why}:${player.hp}`);
    if (player.hp <= 0) end(false, "You were slain");
  }

  function moveEnemy(e, dx, dy) {
    const nx = e.x + dx;
    const ny = e.y + dy;
    if (nx === player.x && ny === player.y) {
      return hurt(`${e.type}!`);
    }
    if (solid(nx, ny) || enemyAt(nx, ny) || (nx === exit.x && ny === exit.y)) return;
    e.x = nx;
    e.y = ny;
  }

  function tick(n) {
    beat = n;
    if (started && lastActed < n) {
      skippedBeats++;
      if (combo > 0) combo = 0;
    }
    for (const s of L.spawns) {
      if (
        s.beat !== n ||
        tile(s.x, s.y) !== "." ||
        enemyAt(s.x, s.y) ||
        (player.x === s.x && player.y === s.y)
      ) continue;
      enemies.push({
        type: s.type,
        x: s.x,
        y: s.y,
        hp: ENEMY_DEF[s.type].hp,
        born: n,
        homeX: s.x,
        homeY: s.y,
      });
    }
    for (const e of [...enemies]) {
      const age = n - e.born;
      if (age === 0 || over) continue;
      if (e.type === "bat") {
        const idx = Math.floor(rand() * 4);
        const [, dx, dy] = DIR_LIST[idx];
        moveEnemy(e, dx, dy);
      } else if (e.type === "skeleton" && age % 2 === 0) {
        const ddx = player.x - e.x;
        const ddy = player.y - e.y;
        const tryX = Math.abs(ddx) >= Math.abs(ddy);
        const [dx, dy] = tryX ? [Math.sign(ddx), 0] : [0, Math.sign(ddy)];
        if (solid(e.x + dx, e.y + dy) && !(e.x + dx === player.x && e.y + dy === player.y)) {
          moveEnemy(e, tryX ? 0 : Math.sign(ddx), tryX ? Math.sign(ddy) : 0);
        } else {
          moveEnemy(e, dx, dy);
        }
      } else if (e.type === "slime" && age % 2 === 0) {
        const up = e.y === e.homeY;
        moveEnemy(e, 0, up ? -1 : 1);
      }
    }
    if (tile(player.x, player.y) === "^" && spikesUp() && !over) hurt("spikes!");
  }

  function advanceToMs(ms) {
    if (ms < clockMs) throw new Error(`Non-monotonic clock: ${ms} < ${clockMs}`);
    clockMs = ms;
    const gt = ms / 1000;
    while (!over && gt >= beatToTime(nextTick, bpm, base) + GOOD) {
      tick(nextTick++);
    }
    if (!over && timeToBeat(gt, bpm, base) >= L.beats) {
      end(false, "The song ended. You are trapped forever.");
    }
  }

  function stepKey(dirCode, ms) {
    const dir = DIR_MAP[dirCode];
    if (!dir) throw new Error(`Invalid dirCode: ${dirCode}`);
    advanceToMs(ms);
    if (over) return;
    const gt = ms / 1000;
    const { beat: b, delta } = nearestBeat(gt, bpm, base);
    if (b < 0) return;
    started = true;
    let r = judge(delta);
    if (b <= lastActed) r = "Miss";
    counts[r]++;
    const absMs = Math.abs(delta * 1000);
    totalAbsDeltaMs += absMs;
    if (absMs > maxAbsDeltaMs) maxAbsDeltaMs = absMs;

    if (r === "Miss") {
      trace.push(`A:${b}:${dirCode}:Miss:${player.x},${player.y}:${score}`);
      return hurt("stumble!");
    }

    lastActed = b;
    combo++;
    if (combo > maxCombo) maxCombo = combo;
    score += (r === "Perfect" ? 100 : 50) * mult();

    const nx = player.x + dir[0];
    const ny = player.y + dir[1];
    const e = enemyAt(nx, ny);
    if (e) {
      e.hp--;
      if (e.hp <= 0) {
        enemies = enemies.filter((x) => x !== e);
        kills++;
        score += ENEMY_DEF[e.type].pts * mult();
      }
    } else if (!solid(nx, ny)) {
      player.x = nx;
      player.y = ny;
      if (tile(nx, ny) === "^" && spikesUp()) hurt("spikes!");
      if (nx === exit.x && ny === exit.y && exitOpen() && player.hp > 0) {
        end(true, "You escaped the crypt!");
      }
    }
    trace.push(`A:${b}:${dirCode}:${r}:${player.x},${player.y}:${score}:${player.hp}:${combo}:${kills}`);
  }

  function snapshot() {
    return {
      playerX: player.x,
      playerY: player.y,
      hp: player.hp,
      beat,
      nextTick,
      lastActed,
      started,
      combo,
      maxCombo,
      skippedBeats,
      score,
      kills,
      damageTaken,
      over,
      won,
      endReason,
      clearBeat,
      rngState,
      counts: { ...counts },
      enemies: enemies.map((e) => ({ ...e })),
      totalAbsDeltaMs,
      maxAbsDeltaMs,
      clockMs,
    };
  }

  function restore(snap) {
    player.x = snap.playerX;
    player.y = snap.playerY;
    player.hp = snap.hp;
    beat = snap.beat;
    nextTick = snap.nextTick;
    lastActed = snap.lastActed;
    started = snap.started;
    combo = snap.combo;
    maxCombo = snap.maxCombo;
    skippedBeats = snap.skippedBeats;
    score = snap.score;
    kills = snap.kills;
    damageTaken = snap.damageTaken;
    over = snap.over;
    won = snap.won;
    endReason = snap.endReason;
    clearBeat = snap.clearBeat;
    rngState = snap.rngState;
    counts.Perfect = snap.counts.Perfect;
    counts.Good = snap.counts.Good;
    counts.Miss = snap.counts.Miss;
    enemies = snap.enemies.map((e) => ({ ...e }));
    totalAbsDeltaMs = snap.totalAbsDeltaMs;
    maxAbsDeltaMs = snap.maxAbsDeltaMs;
    clockMs = snap.clockMs;
  }

  function getMetrics() {
    const totalJudged = counts.Perfect + counts.Good + counts.Miss;
    const hitCount = counts.Perfect + counts.Good;
    const totalExpectedBeats = won && clearBeat !== null ? clearBeat + 1 : L.beats;
    return {
      won,
      over,
      endReason,
      clearBeat,
      beatsElapsed: clearBeat !== null ? clearBeat + 1 : Math.max(0, beat + 1),
      score,
      hp: Math.max(0, player.hp),
      damageTaken,
      kills,
      combo,
      maxCombo,
      skippedBeats,
      counts: { ...counts },
      totalJudged,
      totalExpectedBeats,
      perfectAccuracyPct: totalExpectedBeats > 0 ? Number(((counts.Perfect / totalExpectedBeats) * 100).toFixed(4)) : 0,
      hitAccuracyPct: totalExpectedBeats > 0 ? Number(((hitCount / totalExpectedBeats) * 100).toFixed(4)) : 0,
      meanAbsDeltaMs: totalJudged > 0 ? Number((totalAbsDeltaMs / totalJudged).toFixed(4)) : 0,
      maxAbsDeltaMs: Number(maxAbsDeltaMs.toFixed(4)),
      player: { x: player.x, y: player.y },
      exit,
      enemiesAlive: enemies.length,
    };
  }

  function getDeterminismHash() {
    const payload = JSON.stringify({
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      seed,
      metrics: getMetrics(),
      trace,
    });
    return "sha256:" + crypto.createHash("sha256").update(payload).digest("hex");
  }

  return {
    L,
    exit,
    tile,
    solid,
    spikesUp,
    gateOpen,
    exitOpen,
    enemyAt,
    advanceToMs,
    stepKey,
    snapshot,
    restore,
    getMetrics,
    getDeterminismHash,
  };
}

export function runReplay(actions, L = LEVEL, seed = DEFAULT_SEED) {
  const sim = createSim(L, seed);
  for (const act of actions) {
    const [dir, msStr] = act.split(":");
    sim.stepKey(dir, Number(msStr));
  }
  if (!sim.getMetrics().over) {
    sim.advanceToMs(Math.round(beatToTime(L.beats, L.bpm, L.offset || 0) * 1000) + 1);
  }
  return {
    metrics: sim.getMetrics(),
    determinismHash: sim.getDeterminismHash(),
  };
}
