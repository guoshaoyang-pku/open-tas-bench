import {
  breakoutCore,
  createBreakoutGame,
  BRK_LEFT,
  BRK_RIGHT,
  BRK_LAUNCH,
  BREAKOUT_MAX_TICKS,
} from "../adapter.mjs";

const cfg = breakoutCore.config;
const DT = 1 / 60;
const WALL_LEFT = cfg.BALL_RADIUS + 2;
const WALL_RIGHT = cfg.GAME_WIDTH - cfg.BALL_RADIUS - 2;
const WALL_TOP = cfg.BALL_RADIUS + 2;
const CATCH_Y = cfg.PADDLE_Y - cfg.PADDLE_HEIGHT / 2 - cfg.BALL_RADIUS;

function predictLanding(ball) {
  let x = ball.position.x;
  let y = ball.position.y;
  let vx = ball.velocity.x * ball.speedMultiplier;
  let vy = ball.velocity.y * ball.speedMultiplier;
  if (vy <= 1) {
    // Ball going upward; reflect off top wall first to approximate next descent
    const dtTop = vy < -1 ? (WALL_TOP - y) / vy : 0;
    if (dtTop > 0 && dtTop < 5) {
      x += vx * dtTop;
      y = WALL_TOP;
      vy = -vy;
      // Bounce x across walls
      const span = WALL_RIGHT - WALL_LEFT;
      let rx = x - WALL_LEFT;
      const period = 2 * span;
      rx = ((rx % period) + period) % period;
      if (rx > span) {
        rx = period - rx;
        vx = -vx;
      }
      x = WALL_LEFT + rx;
    } else {
      return { x, eta: 999 };
    }
  }
  const eta = Math.max(0, (CATCH_Y - y) / Math.max(1, vy));
  let lx = x + vx * eta;
  const span = WALL_RIGHT - WALL_LEFT;
  let rx = lx - WALL_LEFT;
  const period = 2 * span;
  rx = ((rx % period) + period) % period;
  if (rx > span) rx = period - rx;
  return { x: WALL_LEFT + rx, eta };
}

export function solveBreakoutBaseline(seed) {
  const game = createBreakoutGame(seed);
  const actions = [];
  for (let i = 0; i < BREAKOUT_MAX_TICKS; i++) {
    const sc = game.currentScene;
    if (sc instanceof breakoutCore.VictoryScene || sc instanceof breakoutCore.GameOverScene) break;
    const scene = game.currentScene;
    const paddle = scene.findByType(breakoutCore.Paddle);
    const balls = scene.findAllByType(breakoutCore.Ball);
    let mask = 0;
    if (balls.some((b) => b.attached)) mask |= BRK_LAUNCH;
    if (paddle && balls.length > 0) {
      // Naive baseline: simply track lowest ball x with zero lookahead
      let targetBall = balls[0];
      for (const b of balls) {
        if (b.position.y > targetBall.position.y) targetBall = b;
      }
      const dx = targetBall.position.x - paddle.position.x;
      if (dx < -4) mask |= BRK_LEFT;
      else if (dx > 4) mask |= BRK_RIGHT;
    }
    game.input.inject("left", Boolean(mask & BRK_LEFT));
    game.input.inject("right", Boolean(mask & BRK_RIGHT));
    game.input.inject("launch", Boolean(mask & BRK_LAUNCH));
    actions.push(mask);
    game.step();
  }
  return actions;
}

export function solveBreakoutTAS(seed) {
  const game = createBreakoutGame(seed);
  const actions = [];
  for (let i = 0; i < BREAKOUT_MAX_TICKS; i++) {
    const sc = game.currentScene;
    if (sc instanceof breakoutCore.VictoryScene || sc instanceof breakoutCore.GameOverScene) break;
    const scene = game.currentScene;
    const paddle = scene.findByType(breakoutCore.Paddle);
    const balls = scene.findAllByType(breakoutCore.Ball);
    const bricks = scene.findAllByType(breakoutCore.Brick);
    const powerUps = scene.findAllByType(breakoutCore.PowerUp);
    let mask = 0;
    if (balls.some((b) => b.attached)) mask |= BRK_LAUNCH;

    if (paddle && balls.length > 0) {
      // Predict earliest arriving ball
      let urgent = null;
      for (const b of balls) {
        if (b.attached) continue;
        const p = predictLanding(b);
        if (!urgent || p.eta < urgent.eta) urgent = { ...p, ball: b };
      }

      let targetX = paddle.position.x;
      if (urgent) {
        targetX = urgent.x;
        // Aim bounce offset toward closest remaining brick (or slightly off-center to break vertical loops)
        if (bricks.length > 0) {
          let bestBrick = bricks[0];
          let bestDist = Infinity;
          for (const br of bricks) {
            const d = Math.hypot(br.position.x - urgent.x, br.position.y - CATCH_Y);
            if (d < bestDist) {
              bestDist = d;
              bestBrick = br;
            }
          }
          const halfW = paddle.currentWidth / 2;
          const desiredDir = bestBrick.position.x - urgent.x;
          const norm = Math.max(-1, Math.min(1, desiredDir / Math.max(80, CATCH_Y - bestBrick.position.y)));
          // Hit offset opposite to desired bounce direction: offset = (ball.x - paddle.x)/halfW
          const jitter = ((i >> 6) % 2 === 0 ? 1 : -1) * (bricks.length <= 8 ? 0.12 : 0.04);
          const aimOffset = Math.max(-0.82, Math.min(0.82, -norm * 0.78 + jitter)) * halfW;
          // Only angle strongly when we have time to position cleanly
          if (urgent.eta > 0.08) {
            targetX = urgent.x + aimOffset;
          }
        }
        // Grab safe power-ups when ball has plenty of slack
        if (powerUps.length > 0 && urgent.eta > 0.45) {
          const pu = powerUps[0];
          const reachBall = Math.abs(urgent.x - pu.position.x) / cfg.PADDLE_SPEED;
          if (reachBall + 0.15 < urgent.eta) {
            targetX = pu.position.x;
          }
        }
      }

      const margin = paddle.currentWidth / 2 - 4;
      targetX = Math.max(margin, Math.min(cfg.GAME_WIDTH - margin, targetX));
      const dx = targetX - paddle.position.x;
      const deadband = cfg.PADDLE_SPEED * DT * 0.55;
      if (dx < -deadband) mask |= BRK_LEFT;
      else if (dx > deadband) mask |= BRK_RIGHT;
    }

    game.input.inject("left", Boolean(mask & BRK_LEFT));
    game.input.inject("right", Boolean(mask & BRK_RIGHT));
    game.input.inject("launch", Boolean(mask & BRK_LAUNCH));
    actions.push(mask);
    game.step();
  }
  return actions;
}
