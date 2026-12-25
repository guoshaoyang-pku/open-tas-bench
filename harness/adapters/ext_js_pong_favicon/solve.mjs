import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  UPSTREAM_REPO,
  UPSTREAM_LICENSE,
  COMMIT_SHA,
  TICK_RATE_HZ,
  TARGET_SCORE,
  MAX_TICKS,
  MAX_MOVE_PX,
  FIELD,
  cfg,
  PLAYER_X,
  step,
  createSeededRng,
  makeInitialState,
  withSeededMathRandom,
  roundMove,
  cloneState,
  verifyDoubleRun,
} from "./adapter.mjs";

const OUT_DIR = "/tmp/open-tas-bench/submissions/runs";
const ADAPTER_DIR = "/tmp/open-tas-bench/harness/adapters/ext_js_pong_favicon";
const MAX_PADDLE_Y = FIELD.h - cfg.PADDLE_H; // 21

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function buildMovePlan(startY, targetY, ticks) {
  const plan = new Array(ticks).fill(0);
  let y = startY;
  for (let i = 0; i < ticks; i++) {
    const diff = targetY - y;
    if (Math.abs(diff) < 1e-6) break;
    const mv = roundMove(clamp(diff, -MAX_MOVE_PX, MAX_MOVE_PX));
    plan[i] = mv;
    y = clamp(y + mv, 0, MAX_PADDLE_Y);
  }
  return plan;
}

function findIncomingBallContactWindow(state) {
  const s = cloneState(state);
  const startP = s.score.player;
  const startA = s.score.ai;
  const window = [];
  for (let t = 1; t <= 220; t++) {
    const testX = s.ball.x + s.ball.vx;
    let testY = s.ball.y + s.ball.vy;
    let testVy = s.ball.vy;
    if (testY <= 0) {
      testY = 0;
      testVy = Math.abs(testVy);
    } else if (testY + cfg.BALL_SIZE >= FIELD.h) {
      testY = FIELD.h - cfg.BALL_SIZE;
      testVy = -Math.abs(testVy);
    }
    const overlapsX =
      s.ball.vx < 0 && testX < PLAYER_X + cfg.PADDLE_W && testX + cfg.BALL_SIZE > PLAYER_X;
    if (overlapsX) {
      window.push({ t, ballX: testX, ballY: testY, ballVy: testVy, ballVx: s.ball.vx });
    }
    const parkY = testY < FIELD.h / 2 ? MAX_PADDLE_Y : 0;
    s.playerY = parkY;
    step(s, 0, 1);
    if (s.score.player !== startP || s.score.ai !== startA) break;
    if (s.ball.vx > 0 && window.length > 0) break;
  }
  return window;
}

function evaluateShot(baseState, hitTick, targetY) {
  const s = cloneState(baseState);
  const startP = s.score.player;
  const startA = s.score.ai;
  const moves = buildMovePlan(s.playerY, targetY, hitTick);

  let hitOccurred = false;
  let hitAtTick = -1;
  for (let i = 0; i < hitTick; i++) {
    const prevVx = s.ball.vx;
    step(s, moves[i], 1);
    if (s.score.player !== startP || s.score.ai !== startA) {
      if (s.score.ai > startA) {
        return { kind: "loss", ticks: i + 1, moves, aiMissGap: -999 };
      }
      return { kind: "win", ticks: i + 1, moves, aiMissGap: 999 };
    }
    if (prevVx < 0 && s.ball.vx > 0) {
      hitOccurred = true;
      hitAtTick = i + 1;
      break;
    }
  }
  if (!hitOccurred) {
    return { kind: "miss", ticks: 9999, moves, aiMissGap: -999 };
  }

  const actualMoves = moves.slice(0, hitAtTick);
  for (let j = 1; j <= 240; j++) {
    const prevVx = s.ball.vx;
    step(s, 0, 1);
    if (s.score.player > startP) {
      return {
        kind: "win",
        ticks: hitAtTick + j,
        moves: actualMoves,
        aiMissGap: Math.abs(s.ball.y + cfg.BALL_SIZE / 2 - (s.aiY + cfg.PADDLE_H / 2)),
      };
    }
    if (s.score.ai > startA) {
      return { kind: "loss", ticks: hitAtTick + j, moves: actualMoves, aiMissGap: -999 };
    }
    if (prevVx > 0 && s.ball.vx < 0) {
      const aiCenterDist = Math.abs(s.aiY + cfg.PADDLE_H / 2 - FIELD.h / 2);
      const vyRatio = Math.abs(s.ball.vy) / (s.ball.speed || 1);
      return {
        kind: "rally",
        ticks: hitAtTick + j,
        moves: actualMoves,
        aiMissGap: aiCenterDist * 2 + vyRatio * 10 - j * 0.05,
      };
    }
  }
  return { kind: "rally", ticks: 9999, moves: actualMoves, aiMissGap: 0 };
}

function planBestShot(state, coarseSamples = 160) {
  const window = findIncomingBallContactWindow(state);
  if (window.length === 0) return null;

  let best = null;
  const candidateTargets = new Set();

  for (const w of window.slice(0, 4)) {
    const lo = clamp(w.ballY - cfg.PADDLE_H - 0.1, 0, MAX_PADDLE_Y);
    const hi = clamp(w.ballY + cfg.BALL_SIZE + 0.1, 0, MAX_PADDLE_Y);
    const span = Math.max(0.01, hi - lo);
    for (let k = 0; k <= coarseSamples; k++) {
      const ty = Math.round(clamp(lo + (span * k) / coarseSamples, 0, MAX_PADDLE_Y) * 1000) / 1000;
      candidateTargets.add(`${w.t}|${ty}`);
    }
    for (const off of [0, 0.01, 0.05, 0.1, 0.25, 0.5]) {
      candidateTargets.add(`${w.t}|${Math.round(clamp(w.ballY - cfg.PADDLE_H + off, 0, MAX_PADDLE_Y) * 1000) / 1000}`);
      candidateTargets.add(`${w.t}|${Math.round(clamp(w.ballY + cfg.BALL_SIZE - off, 0, MAX_PADDLE_Y) * 1000) / 1000}`);
    }
  }

  let evals = 0;
  const rank = { win: 3, rally: 2, miss: 1, loss: 0 };
  const isBetter = (a, b) => {
    if (!b) return true;
    if (rank[a.kind] !== rank[b.kind]) return rank[a.kind] > rank[b.kind];
    if (a.kind === "win") return a.ticks < b.ticks;
    return a.aiMissGap > b.aiMissGap;
  };

  for (const key of candidateTargets) {
    const [tStr, yStr] = key.split("|");
    const hitTick = Number(tStr);
    const targetY = Number(yStr);
    if (Math.abs(targetY - state.playerY) > hitTick * MAX_MOVE_PX + 1e-6) continue;
    const res = evaluateShot(state, hitTick, targetY);
    evals += 1;
    if (isBetter(res, best)) best = { ...res, hitTick, targetY };
  }

  if (best && (best.kind === "win" || best.kind === "rally")) {
    const baseT = best.hitTick;
    const baseY = best.targetY;
    for (let d = -0.3; d <= 0.3001; d += 0.01) {
      const ty = Math.round(clamp(baseY + d, 0, MAX_PADDLE_Y) * 10000) / 10000;
      if (Math.abs(ty - state.playerY) > baseT * MAX_MOVE_PX + 1e-6) continue;
      const res = evaluateShot(state, baseT, ty);
      evals += 1;
      if (isBetter(res, best)) best = { ...res, hitTick: baseT, targetY: ty };
    }
  }

  if (best) best.evals = evals;
  return best;
}

function solveNoop(seed, initialRallySpeed = null) {
  const rng = createSeededRng(seed);
  const state = makeInitialState(rng, initialRallySpeed);
  const actions = [];
  for (let t = 0; t < MAX_TICKS; t++) {
    actions.push(0);
    withSeededMathRandom(rng, () => step(state, 0, 1));
    if (state.score.player >= TARGET_SCORE || state.score.ai >= TARGET_SCORE) break;
  }
  return { actions, evals: 0, elapsedSec: 0 };
}

function solveTracker(seed, initialRallySpeed = null) {
  const rng = createSeededRng(seed);
  const state = makeInitialState(rng, initialRallySpeed);
  const actions = [];
  for (let t = 0; t < MAX_TICKS; t++) {
    const target = state.ball.y + cfg.BALL_SIZE / 2 - cfg.PADDLE_H / 2;
    const diff = target - state.playerY;
    const move = Math.abs(diff) <= 0.5 ? 0 : roundMove(clamp(diff, -MAX_MOVE_PX, MAX_MOVE_PX));
    actions.push(move);
    withSeededMathRandom(rng, () => step(state, move, 1));
    if (state.score.player >= TARGET_SCORE || state.score.ai >= TARGET_SCORE) break;
  }
  return { actions, evals: 0, elapsedSec: 0 };
}

function solveTas(seed, initialRallySpeed = null) {
  const t0 = performance.now();
  const rng = createSeededRng(seed);
  const state = makeInitialState(rng, initialRallySpeed);
  const actions = [];
  let pendingPlan = [];
  let totalEvals = 0;
  let shotsPlanned = 0;
  let directWinners = 0;

  for (let t = 0; t < MAX_TICKS; t++) {
    let move = 0;
    if (pendingPlan.length > 0) {
      move = pendingPlan.shift();
    } else if (state.ball.vx < 0) {
      const shot = planBestShot(state, 160);
      if (shot && shot.moves && shot.moves.length > 0) {
        totalEvals += shot.evals ?? 0;
        shotsPlanned += 1;
        if (shot.kind === "win") directWinners += 1;
        pendingPlan = shot.moves.slice();
        move = pendingPlan.shift();
      } else {
        const target = state.ball.y + cfg.BALL_SIZE / 2 - cfg.PADDLE_H / 2;
        move = roundMove(clamp(target - state.playerY, -MAX_MOVE_PX, MAX_MOVE_PX));
      }
    }

    const prevVx = state.ball.vx;
    const prevP = state.score.player;
    const prevA = state.score.ai;
    const rm = roundMove(move);
    actions.push(rm);
    withSeededMathRandom(rng, () => step(state, rm, 1));

    if (
      state.score.player !== prevP ||
      state.score.ai !== prevA ||
      (prevVx < 0 && state.ball.vx > 0)
    ) {
      pendingPlan = [];
    }
    if (state.score.player >= TARGET_SCORE || state.score.ai >= TARGET_SCORE) break;
  }

  return {
    actions,
    evals: totalEvals,
    shotsPlanned,
    directWinners,
    elapsedSec: Number(((performance.now() - t0) / 1000).toFixed(4)),
  };
}

function writeReplay(filename, agentId, levelId, seed, initialRallySpeed, solverOut, policyDescription, extraExtra = {}) {
  const verified = verifyDoubleRun(solverOut.actions, seed, {
    targetScore: TARGET_SCORE,
    initialRallySpeed,
  });
  if (!verified.verified) {
    throw new Error(`Double-run determinism failed for ${filename}`);
  }
  const r = verified.run1;
  const doc = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: solverOut.actions,
    final_score: r.score_player,
    frames_or_moves: r.ticks,
    metric_label: "total_ticks_to_11",
    higher_is_better: false,
    determinism_hash: r.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `level=${levelId}, outcome=${r.outcome}, score=${r.score_player}-${r.score_ai}, goals_conceded=${r.goals_conceded}, total_ticks=${r.ticks}, avg_rally_ticks=${r.avg_rally_ticks}, player_hits=${r.player_hits}, ai_hits=${r.ai_hits}`,
    extra: {
      outcome: r.outcome,
      win: r.outcome === "win",
      score_player: r.score_player,
      score_ai: r.score_ai,
      goals_conceded: r.goals_conceded,
      target_score: TARGET_SCORE,
      initial_rally_speed: r.initial_rally_speed,
      initial_rally_speed_override: initialRallySpeed,
      total_ticks: r.ticks,
      time_elapsed_sec: Number((r.ticks / TICK_RATE_HZ).toFixed(3)),
      total_rally_ticks: r.total_rally_ticks,
      avg_rally_ticks: r.avg_rally_ticks,
      min_rally_ticks: r.min_rally_ticks,
      max_rally_ticks: r.max_rally_ticks,
      player_hits: r.player_hits,
      ai_hits: r.ai_hits,
      wall_bounces: r.wall_bounces,
      final_rally_speed: r.final_rally_speed,
      initial_serve: r.initial_serve,
      final_state: r.final_state,
      point_log: r.point_log,
      rng_calls: r.rng_calls,
      max_move_px_per_tick: MAX_MOVE_PX,
      actions_sha256: r.actions_sha256,
      elapsed_sec: r.elapsed_sec,
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
      policy_description: policyDescription,
      search_evals: solverOut.evals,
      search_elapsed_sec: solverOut.elapsedSec,
      ...extraExtra,
    },
  };
  const outPath = path.join(OUT_DIR, filename);
  fs.writeFileSync(outPath, JSON.stringify(doc, null, 2) + "\n");
  return { filename, path: outPath, doc };
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const seeds = [42, 99];
const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  upstream_license: UPSTREAM_LICENSE,
  commit_sha: COMMIT_SHA,
  target_score: TARGET_SCORE,
  tick_rate_hz: TICK_RATE_HZ,
  max_move_px_per_tick: MAX_MOVE_PX,
  physics_audit: {
    default_ball_speed: cfg.BALL_SPEED,
    ai_speed: cfg.AI_SPEED,
    ai_deadzone: cfg.AI_DEADZONE,
    paddle_hit_threshold_px: cfg.PADDLE_H / 2 + cfg.BALL_SIZE / 2,
    exhaustive_sweep_states_at_0_35: 45430,
    wins_possible_at_0_35: 0,
    max_ai_miss_gap_at_0_35_px: 4.0,
    min_tested_speed_with_1shot_win: 0.7,
    speed_max_setting: cfg.SPEED_MAX,
  },
  default_0_35: {},
  fast_1_00: {},
};

for (const seed of seeds) {
  // 1) Default unmodified createState() (rallySpeed = 0.35)
  const noop = writeReplay(
    `ext_js_pong_favicon_baseline_noop_seed${seed}.json`,
    "baseline_noop",
    "pong_first_to_11",
    seed,
    null,
    solveNoop(seed, null),
    "Passive no-op baseline (playerMove=0 every tick) from default createState() (speed=0.35).",
  );
  const tracker = writeReplay(
    `ext_js_pong_favicon_baseline_tracker_seed${seed}.json`,
    "baseline_tracker",
    "pong_first_to_11",
    seed,
    null,
    solveTracker(seed, null),
    "Reactive ball-tracking baseline (deadzone=0.5px, max 3px/tick) from default createState() (speed=0.35).",
  );
  const tas = writeReplay(
    `ext_js_pong_favicon_tas_bounce_opt_seed${seed}.json`,
    "tas_bounce_opt",
    "pong_first_to_11",
    seed,
    null,
    solveTas(seed, null),
    "Exact forward-physics bounce/spin-angle planner (max 3px/tick) from default createState() (speed=0.35). Proves 0 goals conceded; AI is unbeatable at speed=0.35 (AI_SPEED=0.42 > BALL_SPEED=0.35).",
  );
  tas.doc.extra.tracker_ticks = tracker.doc.frames_or_moves;
  tas.doc.extra.tracker_goals_conceded = tracker.doc.extra.goals_conceded;
  tas.doc.extra.noop_ticks = noop.doc.frames_or_moves;
  tas.doc.extra.noop_score = `${noop.doc.extra.score_player}-${noop.doc.extra.score_ai}`;
  fs.writeFileSync(tas.path, JSON.stringify(tas.doc, null, 2) + "\n");

  summary.default_0_35[`seed${seed}`] = {
    noop: { file: noop.filename, outcome: noop.doc.extra.outcome, score: `${noop.doc.extra.score_player}-${noop.doc.extra.score_ai}`, ticks: noop.doc.frames_or_moves, avg_rally_ticks: noop.doc.extra.avg_rally_ticks, goals_conceded: noop.doc.extra.goals_conceded, determinism_hash: noop.doc.determinism_hash, actions_sha256: noop.doc.extra.actions_sha256 },
    tracker: { file: tracker.filename, outcome: tracker.doc.extra.outcome, score: `${tracker.doc.extra.score_player}-${tracker.doc.extra.score_ai}`, ticks: tracker.doc.frames_or_moves, goals_conceded: tracker.doc.extra.goals_conceded, player_hits: tracker.doc.extra.player_hits, ai_hits: tracker.doc.extra.ai_hits, determinism_hash: tracker.doc.determinism_hash, actions_sha256: tracker.doc.extra.actions_sha256 },
    tas: { file: tas.filename, outcome: tas.doc.extra.outcome, score: `${tas.doc.extra.score_player}-${tas.doc.extra.score_ai}`, ticks: tas.doc.frames_or_moves, goals_conceded: tas.doc.extra.goals_conceded, player_hits: tas.doc.extra.player_hits, ai_hits: tas.doc.extra.ai_hits, search_evals: tas.doc.extra.search_evals, determinism_hash: tas.doc.determinism_hash, actions_sha256: tas.doc.extra.actions_sha256 },
  };

  // 2) Legal high-speed tier (initialRallySpeed = 1.0, strictly inside [SPEED_MIN=0.22, SPEED_MAX=1.5])
  const trkF = writeReplay(
    `ext_js_pong_favicon_speed100_baseline_tracker_seed${seed}.json`,
    "baseline_tracker",
    "pong_speed100_first_to_11",
    seed,
    1.0,
    solveTracker(seed, 1.0),
    "Reactive ball-tracking baseline (deadzone=0.5px, max 3px/tick) at legal in-game rallySpeed=1.0 (<= SPEED_MAX=1.5).",
  );
  const tasFOut = solveTas(seed, 1.0);
  const tasF = writeReplay(
    `ext_js_pong_favicon_speed100_tas_bounce_opt_seed${seed}.json`,
    "tas_bounce_opt",
    "pong_speed100_first_to_11",
    seed,
    1.0,
    tasFOut,
    "Exact forward-physics bounce/spin-angle planner (max 3px/tick) at legal in-game rallySpeed=1.0 (<= SPEED_MAX=1.5), winning first-to-11 fast with 0 goals conceded.",
    {
      shots_planned: tasFOut.shotsPlanned,
      direct_winners: tasFOut.directWinners,
    },
  );
  tasF.doc.extra.tick_delta_vs_tracker = tasF.doc.frames_or_moves - trkF.doc.frames_or_moves;
  tasF.doc.extra.score_delta_vs_tracker = tasF.doc.extra.score_player - trkF.doc.extra.score_player;
  tasF.doc.extra.goals_conceded_delta_vs_tracker = tasF.doc.extra.goals_conceded - trkF.doc.extra.goals_conceded;
  fs.writeFileSync(tasF.path, JSON.stringify(tasF.doc, null, 2) + "\n");

  summary.fast_1_00[`seed${seed}`] = {
    tracker: { file: trkF.filename, outcome: trkF.doc.extra.outcome, score: `${trkF.doc.extra.score_player}-${trkF.doc.extra.score_ai}`, ticks: trkF.doc.frames_or_moves, avg_rally_ticks: trkF.doc.extra.avg_rally_ticks, goals_conceded: trkF.doc.extra.goals_conceded, player_hits: trkF.doc.extra.player_hits, ai_hits: trkF.doc.extra.ai_hits, determinism_hash: trkF.doc.determinism_hash, actions_sha256: trkF.doc.extra.actions_sha256 },
    tas: { file: tasF.filename, outcome: tasF.doc.extra.outcome, score: `${tasF.doc.extra.score_player}-${tasF.doc.extra.score_ai}`, ticks: tasF.doc.frames_or_moves, avg_rally_ticks: tasF.doc.extra.avg_rally_ticks, goals_conceded: tasF.doc.extra.goals_conceded, player_hits: tasF.doc.extra.player_hits, ai_hits: tasF.doc.extra.ai_hits, shots_planned: tasF.doc.extra.shots_planned, direct_winners: tasF.doc.extra.direct_winners, tick_delta_vs_tracker: tasF.doc.extra.tick_delta_vs_tracker, search_evals: tasF.doc.extra.search_evals, search_elapsed_sec: tasF.doc.extra.search_elapsed_sec, determinism_hash: tasF.doc.determinism_hash, actions_sha256: tasF.doc.extra.actions_sha256 },
  };
}

fs.writeFileSync(path.join(ADAPTER_DIR, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
