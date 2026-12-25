import { createRng } from './rng.mjs';

// Faithful headless port of RomaRogov/scenoco-three examples/breakout (commit b3e893a7)
export const BREAKOUT_CONST = {
  tickRateHz: 60,
  dt: 1 / 60,
  wallLeft: -9.2,
  wallRight: 9.2,
  wallTop: 15.5,
  floorY: -0.35,
  paddleY: 1.0,
  paddleHalfWidth: 1.6,
  paddleHalfHeight: 0.25,
  paddleSpeed: 18.0,
  ballRadius: 0.3,
  restHeight: 0.62,
  steerDeg: 62,
  minVertical: 0.21,
  brickHalfW: 1.12,
  brickHalfH: 0.38,
  pointsPerHit: 50,
  startingLives: 3,
  wideScale: 1.55,
  slimScale: 0.62,
  bonusDurations: { laser: 9.0, wide: 14.0, slim: 14.0 },
  fireEvery: 0.24,
  boltSpeed: 26.0,
  pickupFallSpeed: 4.5,
  pickupHalfSize: 0.45,
};

function brickList(baseY, defs) {
  return defs.map(([x, dy, hits = 1, bonus = 'none'], i) => ({
    id: i,
    x,
    y: baseY + dy,
    hits,
    left: hits,
    bonus,
    alive: true,
  }));
}

export const LEVELS = [
  {
    name: 'NEON GRID',
    ballSpeed: 14,
    bricks: () => brickList(13.9, [
      [-7.65, 0, 2], [-5.1, 0, 2], [-2.55, 0, 2], [0, 0, 2], [2.55, 0, 2], [5.1, 0, 2], [7.65, 0, 2],
      [-7.65, -1, 1], [-5.1, -1, 1, 'wide'], [-2.55, -1, 1], [0, -1, 1], [2.55, -1, 1], [5.1, -1, 1, 'multi'], [7.65, -1, 1],
      [-5.1, -2, 1], [-2.55, -2, 1], [0, -2, 1, 'laser'], [2.55, -2, 1], [5.1, -2, 1],
    ]),
  },
  {
    name: 'FORTRESS',
    ballSpeed: 16,
    bricks: () => brickList(14.4, [
      [-5.1, 0, 2], [-2.55, 0, 2], [0, 0, 2], [2.55, 0, 2], [5.1, 0, 2],
      [-7.65, -1, 2], [-5.1, -1, 1, 'laser'], [-2.55, -1, 1], [0, -1, 1], [2.55, -1, 1], [5.1, -1, 1, 'multi'], [7.65, -1, 2],
      [-7.65, -2, 2], [-5.1, -2, 1], [-2.55, -2, 3], [0, -2, 3, 'slim'], [2.55, -2, 3], [5.1, -2, 1], [7.65, -2, 2],
      [-7.65, -3, 2], [-5.1, -3, 1, 'multi'], [-2.55, -3, 1], [0, -3, 1, 'wide'], [2.55, -3, 1], [5.1, -3, 1], [7.65, -3, 2],
      [-5.1, -4, 2], [-2.55, -4, 2], [0, -4, 2], [2.55, -4, 2], [5.1, -4, 2],
    ]),
  },
  {
    name: 'GAUNTLET',
    ballSpeed: 18,
    bricks: () => brickList(14.4, [
      [-7.65, 0, 3], [-2.55, 0, 3], [2.55, 0, 3], [7.65, 0, 3],
      [-5.1, -1, 2], [0, -1, 2, 'multi'], [5.1, -1, 2],
      [-7.65, -2, 1, 'laser'], [-5.1, -2, 1], [-2.55, -2, 1], [0, -2, 1, 'multi'], [2.55, -2, 1], [5.1, -2, 1], [7.65, -2, 1, 'wide'],
      [-5.1, -3, 2], [0, -3, 2, 'slim'], [5.1, -3, 2],
      [-7.65, -4, 3], [-2.55, -4, 3], [2.55, -4, 3], [7.65, -4, 3],
    ]),
  },
];

export class BreakoutSim {
  constructor(seed = 42) {
    this.seed = seed;
    this.rng = createRng(seed);
    this.time = 0;
    this.frame = 0;
    this.score = 0;
    this.lives = BREAKOUT_CONST.startingLives;
    this.levelIdx = 0;
    this.combo = 0;
    this.phase = 'ready';
    this.bricksBrokenTotal = 0;
    this.maxCombo = 0;
    this.endReason = null;

    this.initialPaddleOffset = (this.rng() - 0.5) * 4.0;
    this.paddleX = this.initialPaddleOffset;
    this.effects = {};
    this.laserCooldown = 0;
    this.balls = [];
    this.bricks = [];
    this.pickups = [];
    this.bolts = [];
    this.loadLevel(0);
  }

  get paddleScale() {
    if ((this.effects.wide ?? 0) > this.time) return BREAKOUT_CONST.wideScale;
    if ((this.effects.slim ?? 0) > this.time) return BREAKOUT_CONST.slimScale;
    return 1.0;
  }

  get paddleHalfW() {
    return BREAKOUT_CONST.paddleHalfWidth * this.paddleScale;
  }

  get currentLevel() {
    return LEVELS[this.levelIdx];
  }

  loadLevel(idx) {
    this.levelIdx = idx;
    const lv = LEVELS[idx];
    this.bricks = lv.bricks();
    this.pickups = [];
    this.bolts = [];
    this.effects = {};
    this.laserCooldown = 0;
    this.combo = 0;
    this.phase = 'ready';
    this.paddleX = idx === 0 ? this.initialPaddleOffset : 0;
    this.balls = [{
      x: this.paddleX,
      y: BREAKOUT_CONST.paddleY + BREAKOUT_CONST.restHeight,
      vx: 0,
      vy: 0,
    }];
  }

  holdBallSpeed(ball) {
    const spd = this.currentLevel.ballSpeed;
    const len = Math.hypot(ball.vx, ball.vy);
    if (len < 1e-4) {
      ball.vx = 0;
      ball.vy = spd;
      return;
    }
    let dx = ball.vx / len;
    let dy = ball.vy / len;
    if (Math.abs(dy) < BREAKOUT_CONST.minVertical) {
      dy = dy === 0 ? BREAKOUT_CONST.minVertical : Math.sign(dy) * BREAKOUT_CONST.minVertical;
      const r = Math.hypot(dx, dy);
      dx /= r;
      dy /= r;
    }
    ball.vx = dx * spd;
    ball.vy = dy * spd;
  }

  sendBall(ball, angle) {
    const spd = this.currentLevel.ballSpeed;
    ball.vx = Math.sin(angle) * spd;
    ball.vy = Math.cos(angle) * spd;
  }

  hitBrick(brick) {
    if (!brick.alive) return;
    brick.left -= 1;
    if (brick.left > 0) return;
    brick.alive = false;
    this.combo += 1;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.bricksBrokenTotal += 1;
    this.score += BREAKOUT_CONST.pointsPerHit * brick.hits * Math.max(1, this.combo);
    if (brick.bonus !== 'none') {
      this.pickups.push({ x: brick.x, y: brick.y, bonus: brick.bonus });
    }
    if (this.bricks.every((b) => !b.alive)) {
      if (this.levelIdx + 1 < LEVELS.length) {
        this.loadLevel(this.levelIdx + 1);
      } else {
        this.phase = 'won';
        this.endReason = 'victory';
      }
    }
  }

  catchPickup(bonus) {
    if (bonus === 'multi') {
      if (this.phase !== 'playing') return;
      const cur = [...this.balls];
      const spd = this.currentLevel.ballSpeed;
      for (const b of cur) {
        if (this.balls.length >= 12) break;
        const along = Math.atan2(b.vx, b.vy);
        for (const turn of [-0.45, 0.45]) {
          if (this.balls.length >= 12) break;
          this.balls.push({
            x: b.x,
            y: b.y,
            vx: Math.sin(along + turn) * spd,
            vy: Math.cos(along + turn) * spd,
          });
        }
      }
      return;
    }
    if (bonus === 'wide') delete this.effects.slim;
    if (bonus === 'slim') delete this.effects.wide;
    this.effects[bonus] = this.time + BREAKOUT_CONST.bonusDurations[bonus];
  }

  step(action) {
    if (this.phase === 'won' || this.phase === 'lost') return;
    const dt = BREAKOUT_CONST.dt;
    this.time += dt;
    this.frame += 1;

    const move = Math.max(-1, Math.min(1, Number(action?.move ?? 0)));
    const halfW = this.paddleHalfW;
    this.paddleX = Math.max(
      BREAKOUT_CONST.wallLeft + halfW,
      Math.min(BREAKOUT_CONST.wallRight - halfW, this.paddleX + move * BREAKOUT_CONST.paddleSpeed * dt)
    );

    if (this.phase === 'ready') {
      const b = this.balls[0];
      b.x = this.paddleX;
      b.y = BREAKOUT_CONST.paddleY + BREAKOUT_CONST.restHeight;
      if (action?.launch) {
        this.sendBall(b, Math.atan(this.paddleX / 16));
        this.phase = 'playing';
      }
      return;
    }

    this.laserCooldown = Math.max(0, this.laserCooldown - dt);
    if (action?.fire && (this.effects.laser ?? 0) > this.time && this.laserCooldown <= 0) {
      this.laserCooldown = BREAKOUT_CONST.fireEvery;
      const muzzleOff = Math.max(0.4, halfW - 0.35);
      this.bolts.push({ x: this.paddleX - muzzleOff, y: BREAKOUT_CONST.paddleY + 0.5 });
      this.bolts.push({ x: this.paddleX + muzzleOff, y: BREAKOUT_CONST.paddleY + 0.5 });
    }

    const nextBolts = [];
    for (const bolt of this.bolts) {
      bolt.y += BREAKOUT_CONST.boltSpeed * dt;
      if (bolt.y > 18) continue;
      let hit = false;
      for (const br of this.bricks) {
        if (!br.alive) continue;
        if (Math.abs(bolt.x - br.x) <= BREAKOUT_CONST.brickHalfW && Math.abs(bolt.y - br.y) <= BREAKOUT_CONST.brickHalfH) {
          this.hitBrick(br);
          hit = true;
          break;
        }
      }
      if (!hit) nextBolts.push(bolt);
      if (this.phase !== 'playing') return;
    }
    this.bolts = nextBolts;

    const nextPickups = [];
    for (const p of this.pickups) {
      p.y -= BREAKOUT_CONST.pickupFallSpeed * dt;
      if (p.y < -2) continue;
      if (
        Math.abs(p.x - this.paddleX) <= halfW + BREAKOUT_CONST.pickupHalfSize &&
        Math.abs(p.y - BREAKOUT_CONST.paddleY) <= BREAKOUT_CONST.paddleHalfHeight + BREAKOUT_CONST.pickupHalfSize
      ) {
        this.catchPickup(p.bonus);
        continue;
      }
      nextPickups.push(p);
    }
    this.pickups = nextPickups;

    const subDt = dt / 2;
    const r = BREAKOUT_CONST.ballRadius;
    const surviving = [];
    for (const ball of this.balls) {
      let fell = false;
      for (let s = 0; s < 2; s++) {
        this.holdBallSpeed(ball);
        const prevY = ball.y;
        ball.x += ball.vx * subDt;
        ball.y += ball.vy * subDt;

        if (ball.x - r < BREAKOUT_CONST.wallLeft) {
          ball.x = BREAKOUT_CONST.wallLeft + r;
          ball.vx = Math.abs(ball.vx);
        } else if (ball.x + r > BREAKOUT_CONST.wallRight) {
          ball.x = BREAKOUT_CONST.wallRight - r;
          ball.vx = -Math.abs(ball.vx);
        }
        if (ball.y + r > BREAKOUT_CONST.wallTop) {
          ball.y = BREAKOUT_CONST.wallTop - r;
          ball.vy = -Math.abs(ball.vy);
        }

        const pTop = BREAKOUT_CONST.paddleY + BREAKOUT_CONST.paddleHalfHeight;
        if (
          ball.vy < 0 &&
          prevY - r >= pTop - 0.35 &&
          ball.y - r <= pTop &&
          Math.abs(ball.x - this.paddleX) <= halfW + r
        ) {
          ball.y = pTop + r;
          const offset = Math.max(-1, Math.min(1, (ball.x - this.paddleX) / halfW));
          this.sendBall(ball, (offset * BREAKOUT_CONST.steerDeg * Math.PI) / 180);
          this.combo = 0;
        }

        for (const br of this.bricks) {
          if (!br.alive) continue;
          const cx = Math.max(br.x - BREAKOUT_CONST.brickHalfW, Math.min(br.x + BREAKOUT_CONST.brickHalfW, ball.x));
          const cy = Math.max(br.y - BREAKOUT_CONST.brickHalfH, Math.min(br.y + BREAKOUT_CONST.brickHalfH, ball.y));
          const dx = ball.x - cx;
          const dy = ball.y - cy;
          if (dx * dx + dy * dy <= r * r) {
            const ox = BREAKOUT_CONST.brickHalfW + r - Math.abs(ball.x - br.x);
            const oy = BREAKOUT_CONST.brickHalfH + r - Math.abs(ball.y - br.y);
            if (ox < oy) {
              ball.vx = -ball.vx;
              ball.x += ball.x < br.x ? -ox : ox;
            } else {
              ball.vy = -ball.vy;
              ball.y += ball.y < br.y ? -oy : oy;
            }
            this.hitBrick(br);
            if (this.phase !== 'playing') return;
            break;
          }
        }

        if (ball.y - r < BREAKOUT_CONST.floorY) {
          fell = true;
          break;
        }
      }
      if (!fell) surviving.push(ball);
    }

    if (surviving.length > 0) {
      this.balls = surviving;
    } else {
      this.combo = 0;
      this.lives -= 1;
      this.pickups = [];
      this.bolts = [];
      if (this.lives <= 0) {
        this.phase = 'lost';
        this.endReason = 'out_of_lives';
      } else {
        this.phase = 'ready';
        this.balls = [{
          x: this.paddleX,
          y: BREAKOUT_CONST.paddleY + BREAKOUT_CONST.restHeight,
          vx: 0,
          vy: 0,
        }];
      }
    }
  }

  snapshot() {
    return {
      frame: this.frame,
      score: this.score,
      lives: this.lives,
      levelIdx: this.levelIdx,
      bricksBrokenTotal: this.bricksBrokenTotal,
      maxCombo: this.maxCombo,
      phase: this.phase,
      endReason: this.endReason,
      paddleX: Number(this.paddleX.toFixed(4)),
    };
  }
}
