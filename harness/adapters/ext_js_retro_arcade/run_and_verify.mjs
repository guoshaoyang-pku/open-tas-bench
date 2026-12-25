#!/usr/bin/env node
/**
 * Generate, optimize, and double-run verify all ext_js_retro_arcade replays.
 * Covers breakout (l1, l2, l3), tetris (seed42, seed99), flappy (seed42, seed99).
 * Snake is strictly EXCLUDED.
 */
import fs from "node:fs";
import path from "node:path";
import * as B from "./logic/breakout/logic.js";
import * as F from "./logic/flappy/logic.js";
import {
  GAME_ID,
  SHORT_SHA,
  TICK_RATE_HZ,
  DT,
  KEY_PADDLE_SPEED,
  makeRng,
  sha256,
  runBreakout,
  replayBreakout,
  runTetris,
  replayTetris,
  runFlappy,
  replayFlappy,
} from "./adapter.mjs";

const RUNS_DIR = "/tmp/open-tas-build-retro-arcade/runs";
fs.mkdirSync(RUNS_DIR, { recursive: true });

// ---- Fast Breakout TAS optimizer (search launchX across reachable positions + clean aim) ----
function optimizeBreakout(level) {
  const baseline = runBreakout({ mode: "baseline", level, seed: 42 });
  let best = baseline;

  // 1. Check our adapter TAS first
  const tas0 = runBreakout({ mode: "tas", level, seed: 42 });
  if (tas0.extra.cleared && tas0.extra.lives_lost === 0 && tas0.frames_or_moves < best.frames_or_moves) {
    best = tas0;
  }

  // 2. Sweep launchX + simple offset-steered policies (very fast, finds ceiling-breakthrough clears!)
  const launchPositions = [];
  for (let lx = 60; lx <= 260; lx += 10) launchPositions.push(lx);

  const breakOutBiasPolicies = [
    { name: "center", fn: () => 0 },
    { name: "edge_osc", fn: (s, hit) => (hit % 2 === 0 ? 0.65 : -0.65) },
    { name: "left_edge", fn: () => -0.55 },
    { name: "right_edge", fn: () => 0.55 },
    { name: "mild_left", fn: () => -0.3 },
    { name: "mild_right", fn: () => 0.3 },
  ];

  for (const lx of launchPositions) {
    for (const pol of breakOutBiasPolicies) {
      const s = B.createState();
      s.level = level;
      s.bricks = B.makeBricks(level);
      const startBricks = s.bricks.length;
      const actions = [];
      let cleared = false;
      let livesLost = 0;
      let over = false;
      let paddleHits = 0;
      let ticks = 0;
      const maxT = best.frames_or_moves - 1;

      for (let t = 0; t < maxT; t++) {
        let cmd = "0";
        if (s.status === "ready") {
          const dx = lx - s.paddleX;
          if (Math.abs(dx) > 2.6) cmd = dx > 0 ? "R" : "L";
          else cmd = "S";
        } else {
          const off = pol.fn(s, paddleHits);
          const targetX = Math.max(
            B.PADDLE_W / 2,
            Math.min(B.W - B.PADDLE_W / 2, s.ballX - off * (B.PADDLE_W / 2))
          );
          const dx = targetX - s.paddleX;
          if (Math.abs(dx) > 2.6) cmd = dx > 0 ? "R" : "L";
        }
        if (cmd !== "0") actions.push(`${t}:${cmd}`);
        if (cmd === "S") B.launch(s);
        else if (cmd === "L") B.movePaddle(s, s.paddleX - KEY_PADDLE_SPEED * DT);
        else if (cmd === "R") B.movePaddle(s, s.paddleX + KEY_PADDLE_SPEED * DT);
        const ev = B.tick(s, DT);
        ticks = t + 1;
        if (ev.paddleHit) paddleHits++;
        if (ev.lost) { livesLost++; break; }
        if (ev.cleared) { cleared = true; break; }
        if (ev.over) { over = true; break; }
      }

      if (cleared && livesLost === 0 && ticks < best.frames_or_moves) {
        const actionsSha = sha256(JSON.stringify(actions));
        const stateDigest = sha256(
          JSON.stringify({
            paddleX: Math.round(s.paddleX * 10000) / 10000,
            ballX: Math.round(s.ballX * 10000) / 10000,
            ballY: Math.round(s.ballY * 10000) / 10000,
            vx: Math.round(s.vx * 10000) / 10000,
            vy: Math.round(s.vy * 10000) / 10000,
            level: s.level,
            lives: s.lives,
            score: s.score,
            status: s.status,
            alive: s.bricks.map((b) => (b.alive ? 1 : 0)).join(""),
          })
        );
        const payload = {
          schema_version: "1.0",
          game_id: GAME_ID,
          commit_sha: SHORT_SHA,
          level_id: `breakout_l${level}`,
          rng_seed: 42,
          tick_rate_hz: TICK_RATE_HZ,
          actions,
          final_score: s.score,
          frames_or_moves: ticks,
          metric_label: "score",
          higher_is_better: true,
          agent_id: `retro_arcade_breakout_tas_v2_${pol.name}`,
          verified_at: new Date().toISOString(),
          verified_double_run: false,
          extra: {
            subgame: "breakout",
            level,
            cleared,
            game_over: over,
            lives_remaining: s.lives,
            lives_lost: livesLost,
            ticks,
            bricks_total: startBricks,
            bricks_broken: startBricks,
            bricks_remaining: 0,
            paddle_hits: paddleHits,
            launch_x: lx,
            policy: pol.name,
            actions_count: actions.length,
            actions_sha256: actionsSha,
            state_digest: stateDigest,
          },
        };
        payload.determinism_hash = sha256(
          JSON.stringify({
            game_id: payload.game_id,
            commit_sha: payload.commit_sha,
            level_id: payload.level_id,
            rng_seed: payload.rng_seed,
            tick_rate_hz: payload.tick_rate_hz,
            final_score: payload.final_score,
            frames_or_moves: payload.frames_or_moves,
            actions_sha256: actionsSha,
            state_digest: stateDigest,
          })
        );
        best = payload;
      }
    }
  }
  return { baseline, tas: best };
}

// ---- Clean Flappy TAS (exact 100-pipe survival with minimal flaps via threshold sweep) ----
function optimizeFlappy(seed, targetScore = 100) {
  const baseline = runFlappy({ mode: "baseline", seed, targetScore });
  let best = null;

  // Test clean target offsets inside the gap: larger offset below center waits longer -> fewer flaps,
  // while still guaranteeing 0 deaths via peak-clearance check.
  for (const gapBias of [10, 20, 30, 38, 44, 50, 56]) {
    for (const vyGate of [0, 40, 80, 120, 180, 240, 300]) {
      const rng = makeRng(seed);
      const s = F.createState();
      const actions = [];
      let flaps = 0;
      let ticks = 0;
      let cleared = false;

      for (let t = 0; t < 13000; t++) {
        let doFlap = false;
        if (s.status === "ready") {
          doFlap = true;
        } else {
          // Find next pipe whose right edge >= bird left edge
          let pipe = null;
          for (const p of s.pipes) {
            if (p.x + F.PIPE_W >= F.BIRD_X - F.BIRD_R) { pipe = p; break; }
          }
          const targetY = pipe ? pipe.gapY + gapBias : F.H / 2 + 24;
          const gapBot = pipe ? pipe.gapY + F.PIPE_GAP / 2 - F.BIRD_RY : F.H - F.GROUND_H - 12;
          const nextVy = s.birdVy + 1200 * DT;
          const nextY = s.birdY + nextVy * DT;
          // Mandatory safety save against ground or lower pipe edge
          if (s.birdVy > 0 && nextY >= Math.min(F.H - F.GROUND_H - F.BIRD_RY - 2, gapBot - 2)) {
            doFlap = true;
          } else if (s.birdY > targetY && s.birdVy >= vyGate) {
            // Check not hitting ceiling
            if (s.birdY - 62 > 2) doFlap = true;
          }
        }
        if (doFlap) {
          F.flap(s);
          actions.push(`${t}:F`);
          flaps++;
        }
        F.tick(s, DT, rng);
        ticks = t + 1;
        if (s.status === "dead") break;
        if (s.score >= targetScore) { cleared = true; break; }
      }

      if (cleared && (!best || flaps < best.extra.flaps)) {
        const actionsSha = sha256(JSON.stringify(actions));
        const stateDigest = sha256(
          JSON.stringify({
            birdY: Math.round(s.birdY * 10000) / 10000,
            birdVy: Math.round(s.birdVy * 10000) / 10000,
            score: s.score,
            status: s.status,
            pipes: s.pipes.map((p) => [
              Math.round(p.x * 10000) / 10000,
              Math.round(p.gapY * 10000) / 10000,
              p.passed ? 1 : 0,
            ]),
          })
        );
        const payload = {
          schema_version: "1.0",
          game_id: GAME_ID,
          commit_sha: SHORT_SHA,
          level_id: `flappy_seed${seed}`,
          rng_seed: seed,
          tick_rate_hz: TICK_RATE_HZ,
          actions,
          final_score: s.score,
          frames_or_moves: ticks,
          metric_label: "score",
          higher_is_better: true,
          agent_id: "retro_arcade_flappy_tas_v2",
          verified_at: new Date().toISOString(),
          verified_double_run: false,
          extra: {
            subgame: "flappy",
            target_score: targetScore,
            cleared,
            game_over: false,
            deaths: 0,
            flaps,
            gap_bias: gapBias,
            vy_gate: vyGate,
            ticks,
            actions_count: actions.length,
            actions_sha256: actionsSha,
            state_digest: stateDigest,
          },
        };
        payload.determinism_hash = sha256(
          JSON.stringify({
            game_id: payload.game_id,
            commit_sha: payload.commit_sha,
            level_id: payload.level_id,
            rng_seed: payload.rng_seed,
            tick_rate_hz: payload.tick_rate_hz,
            final_score: payload.final_score,
            frames_or_moves: payload.frames_or_moves,
            actions_sha256: actionsSha,
            state_digest: stateDigest,
          })
        );
        best = payload;
      }
    }
  }
  return { baseline, tas: best || baseline };
}

function verifyAndSave(filename, payload, replayer) {
  const rep1 = replayer(payload);
  const rep2 = replayer(payload);
  const match =
    rep1.determinism_hash === payload.determinism_hash &&
    rep2.determinism_hash === payload.determinism_hash &&
    rep1.actions_sha256 === payload.extra.actions_sha256 &&
    rep2.actions_sha256 === payload.extra.actions_sha256 &&
    rep1.final_score === payload.final_score;
  if (!match) {
    throw new Error(`Determinism mismatch for ${filename}!`);
  }
  payload.verified_double_run = true;
  const fullPath = path.join(RUNS_DIR, filename);
  fs.writeFileSync(fullPath, JSON.stringify(payload, null, 2) + "\n", "utf-8");
  return {
    file: filename,
    subgame: payload.extra.subgame,
    level_id: payload.level_id,
    seed: payload.rng_seed,
    agent_id: payload.agent_id,
    final_score: payload.final_score,
    ticks: payload.frames_or_moves,
    cleared: payload.extra.cleared ?? null,
    game_over: payload.extra.game_over ?? null,
    lives_lost: payload.extra.lives_lost ?? null,
    deaths: payload.extra.deaths ?? null,
    lines: payload.extra.lines ?? null,
    tetris_level: payload.extra.subgame === "tetris" ? payload.extra.level : null,
    tetrises: payload.extra.tetrises ?? null,
    flaps: payload.extra.flaps ?? null,
    actions_count: payload.extra.actions_count,
    determinism_hash: payload.determinism_hash,
    actions_sha256: payload.extra.actions_sha256,
    verified_double_run: true,
  };
}

const summary = [];

// 1. Breakout (levels 1, 2, 3 — no RNG in Breakout, verified with seed42)
for (const lvl of [1, 2, 3]) {
  const { baseline, tas } = optimizeBreakout(lvl);
  summary.push(verifyAndSave(`ext_js_retro_arcade_breakout_l${lvl}_baseline_s42.json`, baseline, replayBreakout));
  summary.push(verifyAndSave(`ext_js_retro_arcade_breakout_l${lvl}_tas_s42.json`, tas, replayBreakout));
}

// 2. Tetris (seed42 & seed99, 1500 ticks @ 60 Hz)
for (const seed of [42, 99]) {
  const base = runTetris({ mode: "baseline", seed, maxTicks: 1500 });
  const tas = runTetris({ mode: "tas", seed, maxTicks: 1500 });
  summary.push(verifyAndSave(`ext_js_retro_arcade_tetris_baseline_s${seed}.json`, base, replayTetris));
  summary.push(verifyAndSave(`ext_js_retro_arcade_tetris_tas_s${seed}.json`, tas, replayTetris));
}

// 3. Flappy (seed42 & seed99, target 100 pipes)
for (const seed of [42, 99]) {
  const { baseline, tas } = optimizeFlappy(seed, 100);
  summary.push(verifyAndSave(`ext_js_retro_arcade_flappy_baseline_s${seed}.json`, baseline, replayFlappy));
  summary.push(verifyAndSave(`ext_js_retro_arcade_flappy_tas_s${seed}.json`, tas, replayFlappy));
}

fs.writeFileSync("/tmp/open-tas-build-retro-arcade/summary.json", JSON.stringify(summary, null, 2) + "\n", "utf-8");
for (const row of summary) {
  console.log(
    `${row.file.padEnd(55)} score=${String(row.final_score).padStart(7)} ticks=${String(row.ticks).padStart(5)} clr=${row.cleared} over=${row.game_over} ll=${row.lives_lost} lines=${row.lines} tet=${row.tetrises} flaps=${row.flaps} det=OK`
  );
}
