// Baseline vs Rolling-Horizon Beam Search TAS Solver for mpmamaci/rump-and-jun
// Double-run SHA-256 verified against unmodified upstream src/game.js.

import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  COMMIT_SHA,
  TICK_RATE_HZ,
  createSearchEnv,
  replayAndHash,
} from "./adapter.mjs";

const OUT_DIR =
  process.env.OUT_DIR || "/tmp/open-tas-bench/submissions/runs";
const SUMMARY_PATH =
  process.env.SUMMARY_PATH ||
  "/tmp/open-tas-bench/harness/adapters/ext_js_rump_and_jun/summary.json";
const MAX_TICKS = Number(process.env.MAX_TICKS || 3600); // 60s @ 60Hz
const SEEDS = (process.env.SEEDS || "42,99")
  .split(",")
  .map((s) => Number(s.trim()));

// Macro-action templates (6 ticks = 100ms @ 60Hz)
const MACROS = [
  ["R", "R", "R", "R", "R", "R"], // run right
  ["RJ", "RJ", "RJ", "RJ", "RJ", "RJ"], // full right jump
  ["RJ", "RJ", "R", "R", "R", "R"], // short hop right
  ["R", "RJ", "RJ", "RJ", "RJ", "RJ"], // release & fresh jump right
  ["R", "R", "R", "RJ", "RJ", "RJ"], // delayed jump right
  ["IDLE", "IDLE", "IDLE", "IDLE", "IDLE", "IDLE"], // stall / fast-fall
  ["J", "J", "J", "J", "J", "J"], // vertical jump
  ["L", "L", "L", "L", "L", "L"], // step left / stall
  ["LJ", "LJ", "LJ", "LJ", "LJ", "LJ"], // left wall-jump
  ["L", "LJ", "LJ", "LJ", "LJ", "LJ"], // fresh left wall-jump
];

function evalState(env) {
  const g = env.game;
  const p = g.world.player;
  const margin = p.x - g.camX;
  // Prioritize survival margin & forward progress, plus coins/stomps/powerups
  let val = g.score * 16.0 + p.x * 1.4 + Math.min(margin, 280) * 1.8;
  // Mild preference for mid-screen height (avoids bottom pits while staying clear of top edge)
  if (p.y > 210) val -= (p.y - 210) * 4.5;
  if (p.y < 20) val -= 30;
  // Strong safety penalty near left kill-edge
  if (margin < 48) val -= (48 - margin) * 14;
  if (margin < 20) val -= 400;
  // Power-ups & stability
  if (g.effects.shield) val += 800;
  if (g.effects.doublejump > 0) val += 350;
  if (g.effects.slowmo > 0) val += 120;
  if (g.effects.rocket) val += 8000;
  if (p.onGround) val += 18;
  if (p.wall !== 0) val += 16;
  return val;
}

function selectDiverse(candidates, beamWidth) {
  candidates.sort((a, b) => b.val - a.val);
  const picked = [];
  const used = new Set();
  // First pass: spatial + velocity/contact diversity so jump/wall/ground paths all survive
  for (const c of candidates) {
    const vyBin = c.vy < -60 ? -1 : c.vy > 60 ? 1 : 0;
    const key = `${Math.floor(c.px / 18)}:${Math.floor(c.py / 24)}:${c.og ? 1 : 0}:${vyBin}:${c.wall}`;
    if (!used.has(key)) {
      used.add(key);
      picked.push(c);
      if (picked.length >= beamWidth) return picked;
    }
  }
  // Second pass: fill remaining beam slots with top-scoring states
  for (const c of candidates) {
    if (picked.length >= beamWidth) break;
    if (!picked.includes(c)) picked.push(c);
  }
  return picked;
}

function solveBeam(seed, maxTicks = MAX_TICKS, beamWidth = 48) {
  const t0 = Date.now();
  const { env, snapshot, restore } = createSearchEnv(seed);

  let beam = [
    {
      snap: snapshot(),
      actions: [],
      val: evalState(env),
      px: env.game.world.player.x,
      py: env.game.world.player.y,
      vy: env.game.world.player.vy,
      og: env.game.world.player.onGround,
      wall: env.game.world.player.wall,
      score: env.game.score,
    },
  ];

  // Store checkpoints every step for progressive backtracking
  const history = [beam];
  let bestEver = beam[0];
  let backtracks = 0;
  let stuckCount = 0;
  let lastFailTick = -1;
  let deadEndCount = 0;

  while (beam[0].actions.length < maxTicks) {
    const curTick = beam[0].actions.length;
    const rem = maxTicks - curTick;
    const stepLen = Math.min(MACROS[0].length, rem);
    const next = [];

    for (const node of beam) {
      for (const macro of MACROS) {
        restore(node.snap);
        let dead = false;
        const applied = [];
        for (let i = 0; i < stepLen; i++) {
          const act = macro[i];
          env.step(act);
          applied.push(act);
          if (env.deaths > 0) {
            dead = true;
            break;
          }
        }
        if (dead) continue;
        const p = env.game.world.player;
        const child = {
          snap: snapshot(),
          actions: node.actions.concat(applied),
          val: evalState(env),
          px: p.x,
          py: p.y,
          vy: p.vy,
          og: p.onGround,
          wall: p.wall,
          score: env.game.score,
        };
        next.push(child);
        if (
          child.actions.length > bestEver.actions.length ||
          (child.actions.length === bestEver.actions.length &&
            child.score > bestEver.score)
        ) {
          bestEver = child;
        }
      }
    }

    if (next.length === 0) {
      if (curTick === lastFailTick) stuckCount++;
      else {
        lastFailTick = curTick;
        stuckCount = 1;
      }
      const rewind = Math.min(history.length - 1, 6 * (stuckCount + 1));
      if (rewind >= 2 && backtracks < 35) {
        backtracks++;
        deadEndCount++;
        history.splice(history.length - rewind, rewind);
        // Widen beam slightly on rewind to explore alternative jump/wall-jump timings
        beam = history[history.length - 1];
        continue;
      }
      break;
    }

    const activeWidth = curTick <= lastFailTick + 48 ? Math.min(beamWidth * 2, 96) : beamWidth;
    beam = selectDiverse(next, activeWidth);
    history.push(beam);
    if (history.length > 100) history.shift();
  }

  let finalNode = bestEver;
  for (const n of beam) {
    if (
      n.actions.length > finalNode.actions.length ||
      (n.actions.length === finalNode.actions.length && n.score > finalNode.score)
    ) {
      finalNode = n;
    }
  }
  const elapsedMs = Date.now() - t0;
  return { actions: finalNode.actions, elapsedMs, backtracks, deadEndCount };
}

function buildAndVerifyRun({
  seed,
  levelId,
  agentId,
  fileSlug,
  actions,
  notes,
  extra = {},
}) {
  const r1 = replayAndHash(seed, actions);
  const r2 = replayAndHash(seed, actions);
  const verifiedDouble =
    r1.determinism_hash === r2.determinism_hash &&
    JSON.stringify(r1.metrics) === JSON.stringify(r2.metrics);
  if (!verifiedDouble) {
    throw new Error(
      `DETERMINISM FAILURE for ${fileSlug}: ${r1.determinism_hash} vs ${r2.determinism_hash}`
    );
  }
  const usedActions = actions.slice(0, r1.metrics.ticks);
  const payload = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: usedActions,
    final_score: r1.metrics.score,
    frames_or_moves: r1.metrics.ticks,
    metric_label: "score (meters + 10*coins + 50*combo_stomps)",
    higher_is_better: true,
    determinism_hash: r1.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString().slice(0, 10),
    verified_double_run: true,
    notes,
    extra: {
      ...r1.metrics,
      max_ticks_cap: MAX_TICKS,
      survived_to_cap: r1.metrics.deaths === 0 && r1.metrics.ticks >= MAX_TICKS,
      ...extra,
    },
  };
  const outPath = path.join(OUT_DIR, `${GAME_ID}_${fileSlug}.json`);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + "\n");
  return { outPath, payload };
}

const summary = {
  game_id: GAME_ID,
  repo: "mpmamaci/rump-and-jun",
  license: "MIT",
  commit_sha: COMMIT_SHA,
  tick_rate_hz: TICK_RATE_HZ,
  max_ticks_cap: MAX_TICKS,
  runs: [],
};

for (const seed of SEEDS) {
  // 1. Baseline: hold Right every tick
  const baseActions = Array(MAX_TICKS).fill("R");
  const baseRes = buildAndVerifyRun({
    seed,
    levelId: `endless_runner_seed${seed}`,
    agentId: "baseline_hold_right",
    fileSlug: `baseline_hold_right_seed${seed}`,
    actions: baseActions,
    notes: `Baseline hold-right run on seed ${seed} (cap ${MAX_TICKS} ticks @ 60 Hz).`,
  });
  summary.runs.push({
    file: path.basename(baseRes.outPath),
    seed,
    agent_id: "baseline_hold_right",
    score: baseRes.payload.final_score,
    meters: baseRes.payload.extra.meters,
    coins: baseRes.payload.extra.coins,
    stomp_points: baseRes.payload.extra.stomp_points,
    best_combo: baseRes.payload.extra.best_combo,
    zone: baseRes.payload.extra.zone,
    tier: baseRes.payload.extra.tier,
    deaths: baseRes.payload.extra.deaths,
    ticks: baseRes.payload.frames_or_moves,
    survived_to_cap: baseRes.payload.extra.survived_to_cap,
    fox_triggered: baseRes.payload.extra.fox_triggered,
    determinism_hash: baseRes.payload.determinism_hash,
    verified_double_run: true,
  });
  console.log(
    `[baseline s${seed}] score=${baseRes.payload.final_score} meters=${baseRes.payload.extra.meters}m coins=${baseRes.payload.extra.coins} deaths=${baseRes.payload.extra.deaths} ticks=${baseRes.payload.frames_or_moves} hash=${baseRes.payload.determinism_hash}`
  );

  // 2. Beam Search TAS Solver
  const solved = solveBeam(seed, MAX_TICKS, 48);
  const tasRes = buildAndVerifyRun({
    seed,
    levelId: `endless_runner_seed${seed}`,
    agentId: "tas_beam_mpc_w48",
    fileSlug: `tas_beam_mpc_seed${seed}`,
    actions: solved.actions,
    notes: `Rolling-horizon beam search (width=48..96, 6-tick macros, 100-checkpoint progressive backtrack) on seed ${seed} (cap ${MAX_TICKS} ticks @ 60 Hz).`,
    extra: {
      search_elapsed_ms: solved.elapsedMs,
      backtracks: solved.backtracks,
    },
  });
  summary.runs.push({
    file: path.basename(tasRes.outPath),
    seed,
    agent_id: "tas_beam_mpc_w48",
    score: tasRes.payload.final_score,
    meters: tasRes.payload.extra.meters,
    coins: tasRes.payload.extra.coins,
    stomp_points: tasRes.payload.extra.stomp_points,
    best_combo: tasRes.payload.extra.best_combo,
    zone: tasRes.payload.extra.zone,
    tier: tasRes.payload.extra.tier,
    deaths: tasRes.payload.extra.deaths,
    ticks: tasRes.payload.frames_or_moves,
    survived_to_cap: tasRes.payload.extra.survived_to_cap,
    fox_triggered: tasRes.payload.extra.fox_triggered,
    search_elapsed_ms: solved.elapsedMs,
    backtracks: solved.backtracks,
    determinism_hash: tasRes.payload.determinism_hash,
    verified_double_run: true,
  });
  console.log(
    `[tas_beam s${seed}] score=${tasRes.payload.final_score} meters=${tasRes.payload.extra.meters}m coins=${tasRes.payload.extra.coins} stomps=${tasRes.payload.extra.stomp_points} combo=${tasRes.payload.extra.best_combo} deaths=${tasRes.payload.extra.deaths} ticks=${tasRes.payload.frames_or_moves} cap=${tasRes.payload.extra.survived_to_cap} bt=${solved.backtracks} ms=${solved.elapsedMs} hash=${tasRes.payload.determinism_hash}`
  );
}

fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + "\n");
console.log("Wrote summary to", SUMMARY_PATH);
