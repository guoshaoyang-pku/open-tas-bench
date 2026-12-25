import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createState, step, PLAYER_X, AI_X } from "/tmp/open-tas-ext-batch30/pong-in-a-favicon/src/engine.js";
import { FIELD, cfg } from "/tmp/open-tas-ext-batch30/pong-in-a-favicon/src/settings.js";

export const GAME_ID = "ext_js_pong_favicon";
export const UPSTREAM_REPO = "https://github.com/franzenzenhofer/pong-in-a-favicon";
export const UPSTREAM_LICENSE = "MIT";
export const COMMIT_SHA = "86f4968b6f0128674ea5a53301406429ea1555d9";
export const TICK_RATE_HZ = 60;
export const TARGET_SCORE = 11;
export const MAX_TICKS = 10000;
export const MAX_MOVE_PX = 3; // Matches src/cli.js default STEP_PX = 3 px/tick

export { FIELD, cfg, PLAYER_X, AI_X, createState, step };

export function createSeededRng(seed) {
  let s = (Number(seed) >>> 0);
  let calls = 0;
  return {
    next() {
      calls += 1;
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    getCalls() {
      return calls;
    },
  };
}

export function withSeededMathRandom(rng, fn) {
  const origRandom = Math.random;
  Math.random = () => rng.next();
  try {
    return fn();
  } finally {
    Math.random = origRandom;
  }
}

export function makeInitialState(rng, initialRallySpeed = null) {
  const state = withSeededMathRandom(rng, () => createState());
  if (initialRallySpeed !== null && Number.isFinite(initialRallySpeed)) {
    const scale = initialRallySpeed / state.ball.speed;
    state.rallySpeed = initialRallySpeed;
    state.ball.speed = initialRallySpeed;
    state.ball.vx *= scale;
    state.ball.vy *= scale;
  }
  return state;
}

export function roundMove(v) {
  const clamped = v < -MAX_MOVE_PX ? -MAX_MOVE_PX : v > MAX_MOVE_PX ? MAX_MOVE_PX : v;
  const r = Math.round(clamped * 10000) / 10000;
  return Object.is(r, -0) ? 0 : r;
}

export function cloneState(state) {
  return {
    rallySpeed: state.rallySpeed,
    ball: { ...state.ball },
    playerY: state.playerY,
    aiY: state.aiY,
    score: { ...state.score },
  };
}

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

export function simulateReplay(actions, seed, opts = {}) {
  const targetScore = opts.targetScore ?? TARGET_SCORE;
  const maxTicks = opts.maxTicks ?? MAX_TICKS;
  const initialRallySpeed = opts.initialRallySpeed ?? null;
  const rng = createSeededRng(seed);
  const t0 = performance.now();

  const state = makeInitialState(rng, initialRallySpeed);
  const initialServe = {
    x: Number(state.ball.x.toFixed(6)),
    y: Number(state.ball.y.toFixed(6)),
    vx: Number(state.ball.vx.toFixed(6)),
    vy: Number(state.ball.vy.toFixed(6)),
    speed: Number(state.ball.speed.toFixed(6)),
    dir: state.ball.vx < 0 ? "player" : "ai",
  };

  let ticks = 0;
  let currentRallyStart = 0;
  const pointLog = [];
  let playerHits = 0;
  let aiHits = 0;
  let wallBounces = 0;

  for (let i = 0; i < actions.length && i < maxTicks; i++) {
    const rawMove = Number(actions[i]);
    const move = roundMove(Number.isFinite(rawMove) ? rawMove : 0);
    const prevVx = state.ball.vx;
    const prevVy = state.ball.vy;
    const prevP = state.score.player;
    const prevA = state.score.ai;

    withSeededMathRandom(rng, () => {
      step(state, move, 1);
    });
    ticks += 1;

    const scored = state.score.player !== prevP || state.score.ai !== prevA;
    if (!scored) {
      if (prevVx < 0 && state.ball.vx > 0) playerHits += 1;
      else if (prevVx > 0 && state.ball.vx < 0) aiHits += 1;
      if ((prevVy < 0 && state.ball.vy > 0) || (prevVy > 0 && state.ball.vy < 0)) {
        wallBounces += 1;
      }
    } else {
      const winner = state.score.player > prevP ? "player" : "ai";
      pointLog.push({
        point: pointLog.length + 1,
        winner,
        rally_ticks: ticks - currentRallyStart,
        total_tick: ticks,
        score_after: `${state.score.player}-${state.score.ai}`,
        next_rally_speed: Number(state.rallySpeed.toFixed(6)),
      });
      currentRallyStart = ticks;
    }

    if (state.score.player >= targetScore || state.score.ai >= targetScore) {
      break;
    }
  }

  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(6));
  const outcome =
    state.score.player >= targetScore
      ? "win"
      : state.score.ai >= targetScore
        ? "loss"
        : "timeout";

  const rallyLengths = pointLog.map((p) => p.rally_ticks);
  const totalRallyTicks = rallyLengths.reduce((a, b) => a + b, 0);
  const avgRallyTicks = rallyLengths.length ? Number((totalRallyTicks / rallyLengths.length).toFixed(2)) : 0;
  const maxRallyTicks = rallyLengths.length ? Math.max(...rallyLengths) : 0;
  const minRallyTicks = rallyLengths.length ? Math.min(...rallyLengths) : 0;

  const actionsSha = sha256Hex(JSON.stringify(actions));
  const digestPayload = JSON.stringify({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    seed,
    target_score: targetScore,
    initial_rally_speed: initialRallySpeed ?? cfg.BALL_SPEED,
    outcome,
    score: state.score,
    ticks,
    rally_speed: Number(state.rallySpeed.toFixed(10)),
    playerY: Number(state.playerY.toFixed(10)),
    aiY: Number(state.aiY.toFixed(10)),
    ball: {
      x: Number(state.ball.x.toFixed(10)),
      y: Number(state.ball.y.toFixed(10)),
      vx: Number(state.ball.vx.toFixed(10)),
      vy: Number(state.ball.vy.toFixed(10)),
      speed: Number(state.ball.speed.toFixed(10)),
    },
    player_hits: playerHits,
    ai_hits: aiHits,
    wall_bounces: wallBounces,
    point_log: pointLog,
    actions_sha256: actionsSha,
  });

  return {
    outcome,
    score_player: state.score.player,
    score_ai: state.score.ai,
    goals_conceded: state.score.ai,
    ticks,
    total_rally_ticks: totalRallyTicks,
    avg_rally_ticks: avgRallyTicks,
    max_rally_ticks: maxRallyTicks,
    min_rally_ticks: minRallyTicks,
    player_hits: playerHits,
    ai_hits: aiHits,
    wall_bounces: wallBounces,
    initial_rally_speed: initialRallySpeed ?? cfg.BALL_SPEED,
    final_rally_speed: Number(state.rallySpeed.toFixed(6)),
    initial_serve: initialServe,
    final_state: {
      playerY: Number(state.playerY.toFixed(6)),
      aiY: Number(state.aiY.toFixed(6)),
      ball: {
        x: Number(state.ball.x.toFixed(6)),
        y: Number(state.ball.y.toFixed(6)),
        vx: Number(state.ball.vx.toFixed(6)),
        vy: Number(state.ball.vy.toFixed(6)),
        speed: Number(state.ball.speed.toFixed(6)),
      },
      score: state.score,
      rallySpeed: Number(state.rallySpeed.toFixed(6)),
    },
    point_log: pointLog,
    rng_calls: rng.getCalls(),
    actions_sha256: actionsSha,
    determinism_hash: sha256Hex(digestPayload),
    elapsed_sec: elapsedSec,
  };
}

export function verifyDoubleRun(actions, seed, opts = {}) {
  const r1 = simulateReplay(actions, seed, opts);
  const r2 = simulateReplay(actions, seed, opts);
  const match =
    r1.determinism_hash === r2.determinism_hash &&
    r1.actions_sha256 === r2.actions_sha256 &&
    r1.ticks === r2.ticks &&
    r1.score_player === r2.score_player &&
    r1.score_ai === r2.score_ai;
  return { verified: match, run1: r1, run2: r2 };
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) {
      const k = argv[i].slice(2);
      out[k] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
    }
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = parseArgs(process.argv.slice(2));
  if (args.replay) {
    const raw = JSON.parse(fs.readFileSync(path.resolve(args.replay), "utf8"));
    const v = verifyDoubleRun(raw.actions, raw.rng_seed, {
      targetScore: raw.extra?.target_score ?? TARGET_SCORE,
      initialRallySpeed: raw.extra?.initial_rally_speed_override ?? null,
    });
    const ok =
      v.verified &&
      v.run1.determinism_hash === raw.determinism_hash &&
      v.run1.actions_sha256 === raw.extra?.actions_sha256;
    console.log(
      JSON.stringify(
        {
          file: args.replay,
          verified_double_run: v.verified,
          matches_file_hash: ok,
          determinism_hash: v.run1.determinism_hash,
          actions_sha256: v.run1.actions_sha256,
          outcome: v.run1.outcome,
          score: `${v.run1.score_player}-${v.run1.score_ai}`,
          ticks: v.run1.ticks,
        },
        null,
        2,
      ),
    );
    process.exit(ok ? 0 : 1);
  }
}
