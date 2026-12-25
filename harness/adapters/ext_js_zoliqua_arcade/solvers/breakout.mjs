import * as breakoutGame from "../core/breakout/game.mjs";
import * as breakoutConst from "../core/breakout/constants.mjs";
import * as breakoutAuto from "../core/breakout/autopilot.mjs";
import {
  BREAKOUT_MAX_TICKS,
  BREAKOUT_TARGET_LEVELS,
  encodeBreakoutInput,
} from "../adapter.mjs";

const CANDIDATE_RELS = [-0.88, -0.72, -0.55, -0.38, -0.22, 0.22, 0.38, 0.55, 0.72, 0.88];

function predictBallLanding(ball, slowActive) {
  if (ball.vy <= 0) return { x: ball.x, t: Infinity };
  const factor = slowActive ? breakoutConst.SLOW_FACTOR : 1;
  const effVy = ball.vy * factor;
  const effVx = ball.vx * factor;
  const dy = breakoutConst.PADDLE_Y - breakoutConst.BALL_R - ball.y;
  const t = Math.max(0, dy / effVy);
  const raw = ball.x + effVx * t;
  const span = breakoutConst.FIELD_W - 2 * breakoutConst.BALL_R;
  const period = 2 * span;
  let u = (((raw - breakoutConst.BALL_R) % period) + period) % period;
  if (u > span) u = period - u;
  return { x: breakoutConst.BALL_R + u, t };
}

/**
 * True TAS 1-bounce forward simulation planner:
 * When the earliest descending ball is about to hit the paddle, simulate each
 * candidate bounce offset `rel` in CANDIDATE_RELS through the real physics engine
 * and pick the offset that breaks the most bricks / scores highest in the next bounce.
 */
function pickBestBounceRel(state, ball, landingX, w, maxSafeTravel) {
  const startBricks = breakoutGame.bricksLeft(state);
  const startScore = state.score;
  const startLevel = state.level;

  let bestRel = 0;
  let bestVal = -Infinity;

  for (const rel of CANDIDATE_RELS) {
    const aimOffset = rel * (w / 2);
    const idealTarget = landingX - aimOffset;
    if (idealTarget < w / 2 || idealTarget > breakoutConst.FIELD_W - w / 2) continue;
    if (Math.abs(idealTarget - state.paddleX) > maxSafeTravel) continue;

    // Launch a lightweight 1-ball simulation from the paddle top with exact bounceVelocity
    const nextSpeed = Math.min(
      ball.speed * breakoutConst.PADDLE_SPEEDUP,
      breakoutConst.levelSpeed(state.level) * breakoutConst.MAX_SPEEDUP
    );
    const [vx, vy] = breakoutGame.bounceVelocity(rel, nextSpeed);
    let sim = {
      ...state,
      paddleX: idealTarget,
      balls: [{ ...ball, x: landingX, y: breakoutConst.PADDLE_Y - breakoutConst.BALL_R, vx, vy, speed: nextSpeed, stuck: false }],
      drops: [],
    };
    const ev = [];
    let ticksToHit = 360;
    let firstHitTick = 999;
    let val = 0;
    for (let i = 0; i < 360; i++) {
      ev.length = 0;
      sim = breakoutGame.step(sim, breakoutConst.STEP_MS, { dir: 0, targetX: landingX, launch: false }, ev);
      if (sim.level > startLevel) {
        val = 100000 + (360 - i) * 10;
        break;
      }
      if (sim.balls.length === 0 || sim.status !== "running") {
        val = -10000;
        break;
      }
      let hit = false;
      for (const e of ev) {
        if (e === "brick" || e === "hard") {
          hit = true;
          if (firstHitTick === 999) firstHitTick = i;
        }
        if (e === "paddle" && i > 12) {
          ticksToHit = i;
          i = 9999;
          break;
        }
      }
      if (hit && sim.score > startScore) {
        // Keep simulating briefly to reward multi-brick chain hits
      }
    }
    if (val === 0) {
      const bricksBroken = startBricks - breakoutGame.bricksLeft(sim);
      const scoreGain = sim.score - startScore;
      // Favor breaking bricks fast and hitting high-value top rows / multi-brick chains
      val = scoreGain * 5 + bricksBroken * 400 - (firstHitTick === 999 ? 500 : firstHitTick * 0.5) - ticksToHit * 0.1;
    }
    if (val > bestVal) {
      bestVal = val;
      bestRel = rel;
    }
  }
  return bestRel;
}

function tasBreakoutInput(state, mem) {
  const w = breakoutConst.paddleWidth(state.effects.wideMs);
  const slowActive = state.effects.slowMs > 0;
  let target = state.paddleX;
  let launch = false;

  const freeBalls = state.balls.filter((b) => !b.stuck);
  const stuckBalls = state.balls.filter((b) => b.stuck);

  if (stuckBalls.length > 0 && freeBalls.length === 0) {
    return { dir: 0, targetX: null, launch: true };
  }

  let threatBall = null;
  let threatPred = { x: state.paddleX, t: Infinity };
  for (const b of freeBalls) {
    if (b.vy <= 0) continue;
    const p = predictBallLanding(b, slowActive);
    if (p.t < threatPred.t) {
      threatPred = p;
      threatBall = b;
    }
  }

  if (stuckBalls.length > 0 && threatPred.t > 0.35) {
    launch = true;
  }

  const goodDrops = state.drops.filter(
    (d) => d.kind === "multi" || d.kind === "wide" || d.kind === "life" || d.kind === "slow"
  );

  if (threatBall) {
    const maxSafeTravel = Math.max(0, (threatPred.t - 0.05) * breakoutConst.PADDLE_KEY_SPEED);
    // Plan optimal bounce offset once per descent when ball is reasonably close
    if (threatPred.t < 0.85) {
      if (mem.plannedForLevel !== state.level || Math.abs(threatPred.x - mem.plannedX) > 4 || mem.plannedBallBounce !== mem.bounceCount) {
        mem.plannedRel = pickBestBounceRel(state, threatBall, threatPred.x, w, maxSafeTravel);
        mem.plannedX = threatPred.x;
        mem.plannedBallBounce = mem.bounceCount;
        mem.plannedForLevel = state.level;
      }
      const aimOffset = mem.plannedRel * (w / 2);
      const idealTarget = threatPred.x - aimOffset;
      target = Math.abs(idealTarget - state.paddleX) <= maxSafeTravel ? idealTarget : threatPred.x;
    } else {
      target = threatPred.x;
    }

    if (goodDrops.length > 0 && threatPred.t > 0.42) {
      const lowest = goodDrops.reduce((a, b) => (b.y > a.y ? b : a));
      const dropTime = (breakoutConst.PADDLE_Y - lowest.y) / breakoutConst.DROP_SPEED;
      if (dropTime < threatPred.t - 0.15) {
        target = lowest.x;
      }
    }
  } else if (goodDrops.length > 0) {
    const lowest = goodDrops.reduce((a, b) => (b.y > a.y ? b : a));
    target = lowest.x;
  } else if (freeBalls.length > 0) {
    const lowestBall = freeBalls.reduce((a, b) => (b.y > a.y ? b : a));
    target = lowestBall.x;
  }

  target = Math.max(w / 2, Math.min(breakoutConst.FIELD_W - w / 2, target));
  const diff = target - state.paddleX;
  const dir = Math.abs(diff) <= 1.2 ? 0 : diff < 0 ? -1 : 1;
  return { dir, targetX: null, launch };
}

export function solveBreakout(agentId, seed, targetLevels = BREAKOUT_TARGET_LEVELS) {
  const t0 = performance.now();
  let state = breakoutGame.createInitialState({ status: "running", level: 1, seed: seed >>> 0 });
  const actions = [];
  const mem = { bounceCount: 0, plannedRel: 0, plannedX: -999, plannedBallBounce: -1, plannedForLevel: -1 };
  const events = [];

  for (let tick = 0; tick < BREAKOUT_MAX_TICKS; tick++) {
    if (state.status !== "running" || state.level > targetLevels) break;
    let input;
    if (agentId === "baseline_noop") {
      input = { dir: 0, targetX: null, launch: tick === 0 };
    } else if (agentId === "builtin_autopilot") {
      input = breakoutAuto.autopilotInput(state);
    } else if (agentId === "tas_zero_death_fast") {
      input = tasBreakoutInput(state, mem);
    } else {
      throw new Error(`Unknown breakout agent: ${agentId}`);
    }
    actions.push(encodeBreakoutInput(input));
    events.length = 0;
    state = breakoutGame.step(state, breakoutConst.STEP_MS, input, events);
    for (const ev of events) {
      if (ev === "paddle") mem.bounceCount++;
    }
  }

  return { actions, elapsedSec: (performance.now() - t0) / 1000 };
}
