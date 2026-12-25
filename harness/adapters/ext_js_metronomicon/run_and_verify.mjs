import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  COMMIT_SHA,
  GAME_ID,
  DEFAULT_SEED,
  TICK_RATE_HZ,
  LEVEL,
  DIR_LIST,
  beatToTime,
  createSim,
  runReplay,
} from "./adapter.mjs";

const OUT_RUNS_DIR = "/tmp/open-tas-bench/submissions/runs";
const OUT_SUMMARY = "/tmp/open-tas-bench/harness/adapters/ext_js_metronomicon/summary.json";
const LEVEL_ID = "the_ticking_crypt";
const VERIFIED_AT = new Date().toISOString();

function manhattan(ax, ay, bx, by) {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

// Compute BFS distance map from exit ignoring dynamic gates/spikes/enemies (safe heuristic)
function buildExitDistMap(L) {
  const h = L.map.length;
  const w = L.map[0].length;
  let ex = 0, ey = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (L.map[y][x] === "E") { ex = x; ey = y; }
    }
  }
  const dist = Array.from({ length: h }, () => Array(w).fill(999));
  const q = [[ex, ey]];
  dist[ey][ex] = 0;
  while (q.length) {
    const [x, y] = q.shift();
    for (const [, dx, dy] of DIR_LIST) {
      const nx = x + dx, ny = y + dy;
      if (ny < 0 || ny >= h || nx < 0 || nx >= w) continue;
      if (L.map[ny][nx] === "#") continue;
      if (dist[ny][nx] > dist[y][x] + 1) {
        dist[ny][nx] = dist[y][x] + 1;
        q.push([nx, ny]);
      }
    }
  }
  return { dist, exit: { x: ex, y: ey } };
}

// 1. Baseline: naive greedy bot with +75ms timing offset (inside Good 100ms, outside Perfect 40ms)
function solveBaseline() {
  const sim = createSim(LEVEL, DEFAULT_SEED);
  const actions = [];
  const offsetMs = 75;
  for (let b = 0; b < LEVEL.beats; b++) {
    const ms = Math.round(beatToTime(b, LEVEL.bpm, LEVEL.offset || 0) * 1000) + offsetMs;
    sim.advanceToMs(ms);
    if (sim.getMetrics().over) break;
    const snap = sim.snapshot();
    // Pick direction moving greedily toward exit, preferring non-wall
    let bestDir = "R";
    let bestScore = -1e9;
    for (const [d, dx, dy] of DIR_LIST) {
      const nx = snap.playerX + dx;
      const ny = snap.playerY + dy;
      const t = sim.tile(nx, ny);
      if (t === "#") continue;
      const md = -manhattan(nx, ny, sim.exit.x, sim.exit.y);
      const val = md * 10 + (t === "^" ? -15 : 0);
      if (val > bestScore) {
        bestScore = val;
        bestDir = d;
      }
    }
    sim.stepKey(bestDir, ms);
    actions.push(`${bestDir}:${ms}`);
    if (sim.getMetrics().over) break;
  }
  return actions;
}

// 2. Frame-exact TRUE-TAS beam search solver (0ms delta, 100% Perfect, 0 damage, clear on exact beat 224)
function solveTasSpeedrun() {
  const { dist } = buildExitDistMap(LEVEL);
  const BEAM_WIDTH = 48;
  const TARGET_BEAT = LEVEL.exitBeat; // 224 (absolute theoretical minimum!)

  const initSim = createSim(LEVEL, DEFAULT_SEED);
  let beam = [{
    snap: initSim.snapshot(),
    actions: [],
    priority: 0,
  }];

  const sim = createSim(LEVEL, DEFAULT_SEED);
  let bestWin = null;
  let evaluated = 0;

  for (let b = 0; b <= TARGET_BEAT; b++) {
    const ms = Math.round(beatToTime(b, LEVEL.bpm, LEVEL.offset || 0) * 1000);
    const nextMap = new Map();
    const beatsLeft = TARGET_BEAT - b;

    for (const node of beam) {
      for (const [d] of DIR_LIST) {
        sim.restore(node.snap);
        sim.stepKey(d, ms);
        evaluated++;
        const s = sim.snapshot();
        // If not the final exit beat, advance past tick(b) to check survival against enemies & spikes
        if (!s.won && b < TARGET_BEAT) {
          const tickMs = ms + 101;
          sim.advanceToMs(tickMs);
        }
        const sa = sim.snapshot();
        if (sa.won) {
          if (sa.hp === 5 && sa.counts.Good === 0 && sa.counts.Miss === 0 && sa.skippedBeats === 0) {
            const cand = { snap: sa, actions: [...node.actions, `${d}:${ms}`] };
            if (!bestWin || cand.snap.score > bestWin.snap.score) {
              bestWin = cand;
            }
          }
          continue;
        }
        if (sa.over) continue;
        // Strict TRUE-TAS constraints: 0 damage, 100% Perfect, 0 skipped beats
        if (sa.hp < 5 || sa.counts.Good > 0 || sa.counts.Miss > 0 || sa.skippedBeats > 0) continue;

        const dExit = dist[sa.playerY][sa.playerX];
        // Must be able to reach exit in time (add small safety margin for gates)
        if (dExit > beatsLeft) continue;
        // Avoid standing on exit prematurely before exitBeat with enemies around if better options exist
        const isOnExitEarly = (sa.playerX === sim.exit.x && sa.playerY === sim.exit.y && b < TARGET_BEAT - 1);

        // Deduplicate by (x, y, enemies signature, beat parity handled by same b) keeping highest score
        const eSig = sa.enemies.map((e) => `${e.type[0]}${e.x},${e.y}:${e.hp}`).sort().join("|");
        const key = `${sa.playerX},${sa.playerY}|${eSig}`;
        const prev = nextMap.get(key);
        if (!prev || sa.score > prev.snap.score) {
          // Prefer high score (kills!) while staying comfortably near exit when beatsLeft gets small
          const exitPull = beatsLeft <= 28 ? -dExit * 80 : -dExit * 5;
          const killBonus = sa.kills * 1200;
          const earlyExitPenalty = isOnExitEarly ? -50 : 0;
          // Slight tie-breaker for staying off spike tiles
          const tilePenalty = sim.tile(sa.playerX, sa.playerY) === "^" ? -40 : 0;
          const priority = sa.score + killBonus + exitPull + earlyExitPenalty + tilePenalty;
          nextMap.set(key, {
            snap: sa,
            actions: [...node.actions, `${d}:${ms}`],
            priority,
          });
        }
      }
    }

    if (bestWin) {
      return { actions: bestWin.actions, evaluated, beamWidth: BEAM_WIDTH };
    }

    const candidates = [...nextMap.values()];
    candidates.sort((a, b) => b.priority - a.priority);
    beam = candidates.slice(0, BEAM_WIDTH);
    if (beam.length === 0) {
      throw new Error(`Beam collapsed at beat ${b}`);
    }
  }

  throw new Error("Failed to find winning TRUE-TAS path at exitBeat");
}

function buildReplayRecord({ agentId, actions, run1, notes }) {
  const m = run1.metrics;
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: DEFAULT_SEED,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: m.score,
    frames_or_moves: m.beatsElapsed,
    metric_label: "Score (Higher Better; Min Beats=225)",
    higher_is_better: true,
    determinism_hash: run1.determinismHash,
    agent_id: agentId,
    verified_at: VERIFIED_AT,
    verified_double_run: true,
    notes,
    extra: {
      level_name: LEVEL.name,
      bpm: LEVEL.bpm,
      exit_beat: LEVEL.exitBeat,
      song_beats: LEVEL.beats,
      won: m.won,
      end_reason: m.endReason,
      clear_beat: m.clearBeat,
      beats_elapsed: m.beatsElapsed,
      hp: m.hp,
      damage_taken: m.damageTaken,
      kills: m.kills,
      combo: m.combo,
      max_combo: m.maxCombo,
      skipped_beats: m.skippedBeats,
      judgments: m.counts,
      total_judged: m.totalJudged,
      perfect_accuracy_pct: m.perfectAccuracyPct,
      hit_accuracy_pct: m.hitAccuracyPct,
      mean_abs_delta_ms: m.meanAbsDeltaMs,
      max_abs_delta_ms: m.maxAbsDeltaMs,
      enemies_alive_at_end: m.enemiesAlive,
      action_count: actions.length,
    },
  };
}

function verifyDoubleRun(label, actions) {
  const r1 = runReplay(actions, LEVEL, DEFAULT_SEED);
  const r2 = runReplay(actions, LEVEL, DEFAULT_SEED);
  assert.equal(r1.determinismHash, r2.determinismHash, `${label} determinism mismatch!`);
  assert.deepEqual(r1.metrics, r2.metrics, `${label} metrics mismatch!`);
  return { r1, r2 };
}

fs.mkdirSync(OUT_RUNS_DIR, { recursive: true });

// Run Baseline
const baseActions = solveBaseline();
const baseRes = verifyDoubleRun("baseline", baseActions);
const baseRecord = buildReplayRecord({
  agentId: "baseline_offset75ms_naive",
  actions: baseActions,
  run1: baseRes.r1,
  notes: "Naive greedy baseline at +75ms timing offset (inside Good 100ms, outside Perfect 40ms)",
});
const baseFile = path.join(OUT_RUNS_DIR, "ext_js_metronomicon_the_ticking_crypt_baseline_offset75ms.json");
fs.writeFileSync(baseFile, JSON.stringify(baseRecord, null, 2) + "\n");

// Run TRUE-TAS Speedrun Solver
const tasSearch = solveTasSpeedrun();
const tasRes = verifyDoubleRun("tas_perfect_speedrun", tasSearch.actions);
const tasRecord = buildReplayRecord({
  agentId: "tas_perfect_speedrun_beam48",
  actions: tasSearch.actions,
  run1: tasRes.r1,
  notes: `Frame-exact 1000Hz TRUE-TAS (0ms delta, 100% Perfect, 0 missed beats, 0 damage, exact min exitBeat=${LEVEL.exitBeat}, beam=${tasSearch.beamWidth}, evaluated=${tasSearch.evaluated})`,
});
const tasFile = path.join(OUT_RUNS_DIR, "ext_js_metronomicon_the_ticking_crypt_tas_perfect_speedrun.json");
fs.writeFileSync(tasFile, JSON.stringify(tasRecord, null, 2) + "\n");

const summary = {
  game_id: GAME_ID,
  repo: "MarcoZorn/Metronomicon",
  commit_sha: COMMIT_SHA,
  license: "MIT",
  level_id: LEVEL_ID,
  bpm: LEVEL.bpm,
  exit_beat: LEVEL.exitBeat,
  verified_at: VERIFIED_AT,
  baseline: {
    file: path.basename(baseFile),
    agent_id: baseRecord.agent_id,
    determinism_hash: baseRecord.determinism_hash,
    double_run_match: true,
    metrics: baseRes.r1.metrics,
  },
  tas_speedrun: {
    file: path.basename(tasFile),
    agent_id: tasRecord.agent_id,
    determinism_hash: tasRecord.determinism_hash,
    double_run_match: true,
    states_evaluated: tasSearch.evaluated,
    beam_width: tasSearch.beamWidth,
    metrics: tasRes.r1.metrics,
  },
};
fs.writeFileSync(OUT_SUMMARY, JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
