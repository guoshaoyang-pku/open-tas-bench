#!/usr/bin/env node
/**
 * Headless deterministic adapter for manuel-palacio/brickstorm
 * Upstream commit: 90673e1447 (MIT License)
 * Fixed timestep: 60 Hz with continuous substepping (substepMinPixels = 5).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const UPSTREAM_REPO = 'manuel-palacio/brickstorm';
export const UPSTREAM_COMMIT = '90673e1447';
export const LICENSE = 'MIT';
export const GAME_ID = 'ext_js_brickstorm';
export const TICK_RATE_HZ = 60;
export const DT = 1 / TICK_RATE_HZ;
export const DT_MS = 1000 / TICK_RATE_HZ;

const DEG = Math.PI / 180;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const nzSign = (v) => (v < 0 ? -1 : 1);

export const Tuning = {
  playfield: { width: 540, height: 960, wallThickness: 14, floorY: 960, hudHeight: 64 },
  paddle: {
    y: 880,
    baseWidth: 110,
    minWidth: 70,
    maxWidth: 180,
    height: 16,
    speed: 760,
    maxBounceAngle: (75 * Math.PI) / 180,
    minVerticalFraction: 0.25,
    maxHorizontalFraction: 0.92,
    bounceJitterDeg: 1.0,
    minServeAngleDeg: 5,
  },
  ball: {
    radius: 8,
    baseSpeed: 720,
    minSpeed: 520,
    maxSpeed: 1080,
    speedupPerBrick: 2.4,
    substepMinPixels: 5,
    chargedThreshold: 10,
  },
  bricks: {
    cols: 13,
    rowGap: 2,
    colGap: 2,
    width: 36,
    height: 14,
    fieldOffsetX: 24,
    fieldOffsetY: 150,
    minFieldBottomY: 380,
  },
  powerups: {
    speed: 300,
    width: 50,
    height: 18,
    durations: {
      expand: 18000,
      shrink: 12000,
      slow: 12000,
      fast: 6000,
      through: 8000,
      big: 10000,
      score2x: 15000,
    },
  },
  powerupEffects: {
    throughSpeedMul: 1.05,
    bigScale: 2.0,
    fastSpeedMul: 1.65,
    slowSpeedMul: 0.7,
    fastScoreMul: 1.5,
  },
  score: {
    chainResetMs: 1500,
    maxChain: 8,
    levelClearBonus: 1500,
    perLifeRemainingBonus: 250,
  },
  lives: { initial: 3, extraEvery: 20000, max: 6 },
  antiStall: {
    verticalFractionThreshold: 0.3,
    verticalLockThreshold: 0.985,
    stuckTriggerMs: 500,
    nudgeDeg: 28,
    nudgeMinNoBreakMs: 1200,
    postNudgeWatchMs: 170,
    speedAssistAfterMs: 4000,
    speedAssistBrickCount: 12,
    speedAssistPerFrame: 3.5,
    urgencyStartMs: 3000,
    urgencyRampPerSec: 1.5,
    urgencyMaxPerFrame: 20,
    stallAssist: { afterNoBreakMs: 4000, rampMs: 3000, pullPerSec: 160 },
    endgameAssist: { maxBricks: 3, afterNoBreakMs: 8000, rampMs: 3000, pullPerSec: 70 },
  },
};

const BRICK_ARCHETYPES = {
  S: { id: 'S', kind: 'standard', hits: 1, score: 50, dropChance: 0.16, breakable: true },
  T: { id: 'T', kind: 'tough', hits: 2, score: 90, dropChance: 0.20, breakable: true },
  H: { id: 'H', kind: 'hard', hits: 3, score: 140, dropChance: 0.24, breakable: true },
  I: { id: 'I', kind: 'indestructible', hits: Infinity, score: 0, dropChance: 0, breakable: false },
  '*': { id: '*', kind: 'special', hits: 1, score: 80, dropChance: 1.0, breakable: true },
  B: { id: 'B', kind: 'bomb', hits: 1, score: 120, dropChance: 0, breakable: true },
  M: { id: 'M', kind: 'moving', hits: 1, score: 80, dropChance: 0.15, breakable: true },
  P: { id: 'P', kind: 'bumper', hits: Infinity, score: 10, dropChance: 0, breakable: false },
  C: { id: 'C', kind: 'cursed', hits: 1, score: 60, dropChance: 1.0, breakable: true },
  D: { id: 'D', kind: 'deflector', hits: 2, score: 70, dropChance: 0.12, breakable: true },
};

const POWERUPS = {
  expand: { kind: 'expand', weight: 14, positive: true },
  shrink: { kind: 'shrink', weight: 4, positive: false },
  slow: { kind: 'slow', weight: 10, positive: true },
  fast: { kind: 'fast', weight: 6, positive: false },
  multi: { kind: 'multi', weight: 8, positive: true },
  sticky: { kind: 'sticky', weight: 9, positive: true },
  laser: { kind: 'laser', weight: 9, positive: true },
  through: { kind: 'through', weight: 7, positive: true },
  big: { kind: 'big', weight: 8, positive: true },
  magnet: { kind: 'magnet', weight: 6, positive: true },
  bomb: { kind: 'bomb', weight: 5, positive: true },
  score2x: { kind: 'score2x', weight: 7, positive: true },
  life: { kind: 'life', weight: 2, positive: true },
};

export const LEVELS = {
  1: {
    id: 1,
    name: 'SECTOR ZERO',
    ballSpeedMul: 1.0,
    allowedPowerUps: ['expand', 'slow', 'multi', 'life'],
    rows: [
      '.............',
      '.............',
      '..SSS...SSS..',
      '.SSSSS.SSSSS.',
      '..SS..*..SS..',
      '....SSSSS....',
    ],
  },
  2: {
    id: 2,
    name: 'THE BELT',
    ballSpeedMul: 1.05,
    allowedPowerUps: ['expand', 'slow', 'multi', 'sticky', 'life'],
    rows: [
      '.............',
      '.............',
      '.SSSSSSSSSSS.',
      '..SSSSSSSSS..',
      '.....TTT.....',
      '..SS.S*S.SS..',
      '..SSSSSSSSS..',
    ],
  },
  3: {
    id: 3,
    name: 'ROCK SHOWER',
    ballSpeedMul: 1.1,
    allowedPowerUps: ['expand', 'slow', 'sticky', 'multi', 'big', 'life'],
    rows: [
      '.............',
      '.S..S..S..S..',
      '..SS.SS.SS.S.',
      '.S*S..S..S*S.',
      'T.S.SSTSS.S.T',
      '.SS.SSSSS.SS.',
      'T.S.SSTSS.S.T',
      '.S*S..S..S*S.',
      '..SS.SS.SS.S.',
    ],
  },
  5: {
    id: 5,
    name: 'NEON DISTRICT',
    ballSpeedMul: 1.15,
    allowedPowerUps: ['expand', 'multi', 'sticky', 'laser', 'slow', 'big', 'bomb', 'shrink', 'life'],
    rows: [
      '.............',
      '......*......',
      '.....HSH.....',
      '....HSDSH....',
      '...HSTDTSH...',
      '..HSTSDSTSH..',
      '..HSTS*STSH..',
      '..HSTSDSTSH..',
      '...HSTDTSH...',
      '....HSDSH....',
      '.....HSH.....',
      '.............',
    ],
  },
};

function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function weightedPick(items, weights, rand) {
  let total = 0;
  for (let i = 0; i < weights.length; i++) total += weights[i];
  const r = rand() * total;
  let acc = 0;
  for (let i = 0; i < items.length; i++) {
    acc += weights[i];
    if (r < acc) return items[i];
  }
  return items[items.length - 1];
}

function fieldOffsetYForRows(rowCount) {
  const cellH = Tuning.bricks.height + Tuning.bricks.rowGap;
  const anchored = Tuning.bricks.minFieldBottomY - rowCount * cellH;
  return Math.max(Tuning.bricks.fieldOffsetY, anchored);
}

function paddleReflect(hitOffset, jitterDeg = 0) {
  const off = clamp(hitOffset, -1, 1);
  let angle = off * Tuning.paddle.maxBounceAngle + jitterDeg * DEG;
  const maxAngleFromVert = Math.acos(Tuning.paddle.minVerticalFraction);
  if (Math.abs(angle) > maxAngleFromVert) angle = Math.sign(angle) * maxAngleFromVert;
  return { x: Math.sin(angle), y: -Math.cos(angle) };
}

function serveDirection(attachOffsetPx) {
  const minDeg = Tuning.paddle.minServeAngleDeg;
  const magnitude = Math.max(minDeg, Math.abs(clamp(attachOffsetPx / 4, -20, 20)));
  const angle = nzSign(attachOffsetPx) * magnitude * DEG;
  return { x: Math.sin(angle), y: -Math.cos(angle) };
}

function ensureMinVertical(vx, vy, speed) {
  if (speed <= 0) return { vx, vy };
  let newVx = vx;
  let newVy = vy;
  const maxVx = speed * Tuning.paddle.maxHorizontalFraction;
  if (Math.abs(newVx) > maxVx) newVx = nzSign(newVx) * maxVx;
  const minVy = speed * Tuning.paddle.minVerticalFraction;
  if (Math.abs(newVy) < minVy) newVy = nzSign(newVy) * minVy;
  const mag = Math.hypot(newVx, newVy);
  if (mag > 0) {
    const scale = speed / mag;
    newVx *= scale;
    newVy *= scale;
  }
  return { vx: newVx, vy: newVy };
}

function brickReflect(px, py, x, y, vx, vy, bL, bT, bR, bB, radius) {
  const left = bL - radius;
  const right = bR + radius;
  const top = bT - radius;
  const bottom = bB + radius;
  const dx = x - px;
  const dy = y - py;

  let txNear, txFar;
  if (Math.abs(dx) > 1e-9) {
    const t1 = (left - px) / dx;
    const t2 = (right - px) / dx;
    txNear = Math.min(t1, t2);
    txFar = Math.max(t1, t2);
  } else {
    txNear = px >= left && px <= right ? -Infinity : Infinity;
    txFar = px >= left && px <= right ? Infinity : -Infinity;
  }

  let tyNear, tyFar;
  if (Math.abs(dy) > 1e-9) {
    const t1 = (top - py) / dy;
    const t2 = (bottom - py) / dy;
    tyNear = Math.min(t1, t2);
    tyFar = Math.max(t1, t2);
  } else {
    tyNear = py >= top && py <= bottom ? -Infinity : Infinity;
    tyFar = py >= top && py <= bottom ? Infinity : -Infinity;
  }

  const entry = Math.max(txNear, tyNear);
  const exitT = Math.min(txFar, tyFar);

  if (entry <= exitT && entry <= 1 && exitT >= 0) {
    if (txNear > tyNear) {
      return { vx: -vx, vy, pushX: (dx > 0 ? left : right) - x, pushY: 0 };
    }
    return { vx, vy: -vy, pushX: 0, pushY: (dy > 0 ? top : bottom) - y };
  }

  const penLeft = x - left;
  const penRight = right - x;
  const penTop = y - top;
  const penBottom = bottom - y;
  const minPenX = Math.min(penLeft, penRight);
  const minPenY = Math.min(penTop, penBottom);
  if (minPenX < minPenY) {
    return { vx: -vx, vy, pushX: penLeft < penRight ? -penLeft : penRight, pushY: 0 };
  }
  return { vx, vy: -vy, pushX: 0, pushY: penTop < penBottom ? -penTop : penBottom };
}

function steerVelocity(vx, vy, fx, fy, tx, ty, pull) {
  const speed = Math.hypot(vx, vy);
  if (speed <= 0) return { x: vx, y: vy };
  const dx = tx - fx;
  const dy = ty - fy;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return { x: vx, y: vy };
  let nx = vx + (dx / dist) * pull;
  let ny = vy + (dy / dist) * pull;
  const mag = Math.hypot(nx, ny);
  if (mag <= 0) return { x: vx, y: vy };
  return { x: (nx / mag) * speed, y: (ny / mag) * speed };
}

export class BrickstormEnv {
  constructor(levelId, seed) {
    this.levelDef = LEVELS[levelId];
    if (!this.levelDef) throw new Error(`Unknown level ${levelId}`);
    this.seed = seed >>> 0;
    this.rand = mulberry32(this.seed);
    this.wallLeft = Tuning.playfield.wallThickness;
    this.wallRight = Tuning.playfield.width - Tuning.playfield.wallThickness;
    this.wallTop = Tuning.playfield.hudHeight;
    this.floorY = Tuning.playfield.floorY;
    this.reset();
  }

  reset() {
    this.rand = mulberry32(this.seed);
    this.tick = 0;
    this.timeMs = 0;
    this.score = 0;
    this.chain = 0;
    this.maxChain = 0;
    this.lastBreakAt = -Infinity;
    this.lifeBonusGranted = 0;
    this.lives = Tuning.lives.initial;
    this.phase = 'live';
    this.solved = false;

    this.paddle = {
      x: Tuning.playfield.width / 2,
      y: Tuning.paddle.y,
      width: Tuning.paddle.baseWidth,
      height: Tuning.paddle.height,
      speed: Tuning.paddle.speed * Math.max(1, this.levelDef.ballSpeedMul),
    };

    this.timers = {
      expand: 0,
      shrink: 0,
      slow: 0,
      fast: 0,
      through: 0,
      big: 0,
      score2x: 0,
    };
    this.lastPowerUpKind = null;
    this.capsules = [];
    this.chargedCount = 0;
    this.chargedReady = false;

    this.noBreakMs = 0;
    this.stuckMs = 0;
    this.postNudgeMsLeft = 0;

    const offsetY = fieldOffsetYForRows(this.levelDef.rows.length);
    const cellW = Tuning.bricks.width + Tuning.bricks.colGap;
    const cellH = Tuning.bricks.height + Tuning.bricks.rowGap;
    this.bricks = [];
    this.totalBreakable = 0;
    for (let r = 0; r < this.levelDef.rows.length; r++) {
      const rowStr = this.levelDef.rows[r];
      for (let c = 0; c < rowStr.length; c++) {
        const sym = rowStr[c];
        const arch = BRICK_ARCHETYPES[sym];
        if (!arch) continue;
        const x = Tuning.bricks.fieldOffsetX + c * cellW;
        const y = offsetY + r * cellH;
        const b = {
          id: `${r},${c}`,
          row: r,
          col: c,
          x,
          y,
          w: Tuning.bricks.width,
          h: Tuning.bricks.height,
          kind: arch.kind,
          hp: arch.hits,
          maxHp: arch.hits,
          score: arch.score,
          dropChance: arch.dropChance,
          breakable: arch.breakable,
          alive: true,
        };
        this.bricks.push(b);
        if (b.breakable) this.totalBreakable++;
      }
    }
    this.bricksCleared = 0;
    this.stats = {
      paddleHits: 0,
      brickHits: 0,
      wallHits: 0,
      capsulesCaught: 0,
      nudges: 0,
      drains: 0,
      maxBalls: 1,
    };
    this.balls = [this.makeAttachedBall(0)];
  }

  makeAttachedBall(offsetPx) {
    const baseNatural = Tuning.ball.baseSpeed * this.levelDef.ballSpeedMul;
    return {
      x: this.paddle.x + offsetPx,
      y: this.paddle.y - this.paddle.height / 2 - Tuning.ball.radius - 1,
      vx: 0,
      vy: 0,
      natural: clamp(baseNatural, Tuning.ball.minSpeed, Tuning.ball.maxSpeed * this.levelDef.ballSpeedMul),
      multiplier: 1,
      radius: Tuning.ball.radius,
      attached: true,
      attachOffsetPx: offsetPx,
    };
  }

  effectiveSpeed(ball) {
    return clamp(ball.natural * ball.multiplier, Tuning.ball.minSpeed, Tuning.ball.maxSpeed * this.levelDef.ballSpeedMul);
  }

  aliveBreakableCount() {
    let n = 0;
    for (const b of this.bricks) if (b.alive && b.breakable) n++;
    return n;
  }

  externalScoreMul() {
    let m = 1;
    if (this.timers.score2x > 0) m *= 2;
    if (this.timers.fast > 0) m *= Tuning.powerupEffects.fastScoreMul;
    return m;
  }

  spawnCapsule(x, y, forceNegative = false) {
    const allowed = this.levelDef.allowedPowerUps.filter((k) => {
      if (!(k in POWERUPS)) return false;
      if (forceNegative) return !POWERUPS[k].positive;
      return true;
    });
    const pool = allowed.length > 0 ? allowed : ['expand', 'slow', 'multi'];
    const filtered =
      pool.length > 1 && this.lastPowerUpKind
        ? pool.filter((k) => k !== this.lastPowerUpKind)
        : pool;
    const weights = filtered.map((k) => POWERUPS[k].weight);
    const kind = weightedPick(filtered, weights, this.rand);
    this.lastPowerUpKind = kind;
    this.capsules.push({
      x,
      y,
      w: Tuning.powerups.width,
      h: Tuning.powerups.height,
      kind,
      positive: POWERUPS[kind].positive,
      alive: true,
    });
  }

  applyPowerUp(kind) {
    this.stats.capsulesCaught++;
    switch (kind) {
      case 'expand':
        this.timers.expand = Tuning.powerups.durations.expand;
        this.timers.shrink = 0;
        this.paddle.width = Math.min(Tuning.paddle.maxWidth, Tuning.paddle.baseWidth * 1.45);
        break;
      case 'shrink':
        this.timers.shrink = Tuning.powerups.durations.shrink;
        this.timers.expand = 0;
        this.paddle.width = Math.max(Tuning.paddle.minWidth, Tuning.paddle.baseWidth * 0.72);
        break;
      case 'slow':
        this.timers.slow = Tuning.powerups.durations.slow;
        this.timers.fast = 0;
        for (const b of this.balls) b.multiplier = Tuning.powerupEffects.slowSpeedMul;
        break;
      case 'fast':
        this.timers.fast = Tuning.powerups.durations.fast;
        this.timers.slow = 0;
        for (const b of this.balls) b.multiplier = Tuning.powerupEffects.fastSpeedMul;
        break;
      case 'through':
        this.timers.through = Tuning.powerups.durations.through;
        break;
      case 'big':
        this.timers.big = Tuning.powerups.durations.big;
        for (const b of this.balls) b.radius = Tuning.ball.radius * Tuning.powerupEffects.bigScale;
        break;
      case 'score2x':
        this.timers.score2x = Tuning.powerups.durations.score2x;
        break;
      case 'life':
        this.lives = Math.min(Tuning.lives.max, this.lives + 1);
        break;
      case 'multi': {
        const src = this.balls.find((b) => !b.attached);
        if (src && this.balls.length < 3) {
          const sp = this.effectiveSpeed(src);
          for (const ang of [-24 * DEG, 24 * DEG]) {
            if (this.balls.length >= 3) break;
            const c = Math.cos(ang);
            const s = Math.sin(ang);
            const nvx = src.vx * c - src.vy * s;
            const nvy = src.vx * s + src.vy * c;
            const cleaned = ensureMinVertical(nvx, nvy, sp);
            this.balls.push({
              x: src.x,
              y: src.y,
              vx: cleaned.vx,
              vy: cleaned.vy,
              natural: src.natural,
              multiplier: src.multiplier,
              radius: src.radius,
              attached: false,
              attachOffsetPx: 0,
            });
          }
          if (this.balls.length > this.stats.maxBalls) this.stats.maxBalls = this.balls.length;
        }
        break;
      }
      case 'bomb': {
        const targets = this.bricks.filter((b) => b.alive && b.breakable);
        if (targets.length > 0) {
          const pick = targets[Math.floor(this.rand() * targets.length)];
          this.explodeAround(pick.row, pick.col);
        }
        break;
      }
      default:
        break;
    }
  }

  explodeAround(row, col) {
    for (const b of this.bricks) {
      if (!b.alive || !b.breakable) continue;
      if (Math.abs(b.row - row) <= 1 && Math.abs(b.col - col) <= 1) {
        this.destroyBrick(b, false);
      }
    }
  }

  awardScore(basePoints) {
    const sinceMs = this.timeMs - this.lastBreakAt;
    this.chain =
      sinceMs > Tuning.score.chainResetMs ? 1 : Math.min(this.chain + 1, Tuning.score.maxChain);
    if (this.chain > this.maxChain) this.maxChain = this.chain;
    const chainMul = 1 + (this.chain - 1) * 0.25;
    const pts = Math.round(basePoints * chainMul * this.externalScoreMul());
    this.score += pts;
    this.lastBreakAt = this.timeMs;
    const earned = Math.floor(this.score / Tuning.lives.extraEvery);
    if (earned > this.lifeBonusGranted) {
      this.lives = Math.min(Tuning.lives.max, this.lives + (earned - this.lifeBonusGranted));
      this.lifeBonusGranted = earned;
    }
  }

  destroyBrick(brick, allowDrop = true) {
    if (!brick.alive) return;
    brick.alive = false;
    this.bricksCleared++;
    this.noBreakMs = 0;
    this.awardScore(brick.score);
    for (const bl of this.balls) {
      bl.natural = clamp(
        bl.natural + Tuning.ball.speedupPerBrick,
        Tuning.ball.minSpeed,
        Tuning.ball.maxSpeed * this.levelDef.ballSpeedMul,
      );
    }
    if (allowDrop && brick.dropChance > 0 && this.rand() < brick.dropChance) {
      this.spawnCapsule(brick.x + brick.w / 2, brick.y + brick.h / 2, brick.kind === 'cursed');
    }
    if (brick.kind === 'bomb') {
      this.explodeAround(brick.row, brick.col);
    }
  }

  step(input) {
    if (this.phase !== 'live') return;
    this.tick++;
    this.timeMs += DT_MS;

    for (const key of Object.keys(this.timers)) {
      if (this.timers[key] > 0) {
        this.timers[key] = Math.max(0, this.timers[key] - DT_MS);
        if (this.timers[key] === 0) {
          if (key === 'expand' || key === 'shrink') {
            if (this.timers.expand === 0 && this.timers.shrink === 0) {
              this.paddle.width = Tuning.paddle.baseWidth;
            }
          }
          if (key === 'slow' || key === 'fast') {
            if (this.timers.slow === 0 && this.timers.fast === 0) {
              for (const b of this.balls) b.multiplier = 1;
            }
          }
          if (key === 'big') {
            for (const b of this.balls) b.radius = Tuning.ball.radius;
          }
        }
      }
    }

    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    this.paddle.x += moveDir * this.paddle.speed * DT;
    const minPX = this.wallLeft + this.paddle.width / 2;
    const maxPX = this.wallRight - this.paddle.width / 2;
    this.paddle.x = clamp(this.paddle.x, minPX, maxPX);

    let anyActive = false;
    for (const ball of this.balls) {
      if (ball.attached) {
        ball.x = this.paddle.x + ball.attachOffsetPx;
        ball.y = this.paddle.y - this.paddle.height / 2 - ball.radius - 1;
        if (input.launch) {
          const dir = serveDirection(ball.attachOffsetPx || 1);
          const sp = this.effectiveSpeed(ball);
          ball.vx = dir.x * sp;
          ball.vy = dir.y * sp;
          ball.attached = false;
          this.noBreakMs = 0;
          anyActive = true;
        }
      } else {
        anyActive = true;
      }
    }

    if (anyActive) this.noBreakMs += DT_MS;

    const aliveCount = this.aliveBreakableCount();
    if (this.noBreakMs > Tuning.antiStall.urgencyStartMs) {
      const stallSec = (this.noBreakMs - Tuning.antiStall.urgencyStartMs) / 1000;
      const bump = Math.min(Tuning.antiStall.urgencyMaxPerFrame, stallSec * Tuning.antiStall.urgencyRampPerSec);
      for (const b of this.balls) {
        if (!b.attached) {
          b.natural = clamp(b.natural + bump, Tuning.ball.minSpeed, Tuning.ball.maxSpeed * this.levelDef.ballSpeedMul);
        }
      }
    }
    if (this.noBreakMs > Tuning.antiStall.speedAssistAfterMs && aliveCount <= Tuning.antiStall.speedAssistBrickCount) {
      for (const b of this.balls) {
        if (!b.attached) {
          b.natural = clamp(
            b.natural + Tuning.antiStall.speedAssistPerFrame,
            Tuning.ball.minSpeed,
            Tuning.ball.maxSpeed * this.levelDef.ballSpeedMul,
          );
        }
      }
    }

    const pLeft = this.paddle.x - this.paddle.width / 2;
    const pRight = this.paddle.x + this.paddle.width / 2;
    const pTop = this.paddle.y - this.paddle.height / 2;
    const pBottom = this.paddle.y + this.paddle.height / 2;

    const survivors = [];
    for (const ball of this.balls) {
      if (ball.attached) {
        survivors.push(ball);
        continue;
      }

      const spNow = Math.hypot(ball.vx, ball.vy) || this.effectiveSpeed(ball);
      if (ball === this.balls[0]) {
        if (this.postNudgeMsLeft > 0) {
          this.postNudgeMsLeft -= DT_MS;
          if (this.postNudgeMsLeft <= 0 && Math.abs(ball.vy) / spNow < Tuning.antiStall.verticalFractionThreshold) {
            const ang = Math.acos(clamp(Math.abs(ball.vy) / spNow, 0, 1));
            const nAng = Math.max(0, ang - Tuning.antiStall.nudgeDeg * 1.5 * DEG);
            ball.vx = nzSign(ball.vx) * Math.sin(nAng) * spNow;
            ball.vy = nzSign(ball.vy) * Math.cos(nAng) * spNow;
            this.stats.nudges++;
          }
        } else if (this.noBreakMs >= Tuning.antiStall.nudgeMinNoBreakMs) {
          const vf = Math.abs(ball.vy) / spNow;
          if (vf < Tuning.antiStall.verticalFractionThreshold || vf > Tuning.antiStall.verticalLockThreshold) {
            this.stuckMs += DT_MS;
            if (this.stuckMs >= Tuning.antiStall.stuckTriggerMs) {
              this.stuckMs = 0;
              const ang = Math.acos(clamp(vf, 0, 1));
              if (vf > Tuning.antiStall.verticalLockThreshold) {
                const nAng = ang + Tuning.antiStall.nudgeDeg * DEG;
                ball.vx = nzSign(ball.vx) * Math.sin(nAng) * spNow;
                ball.vy = nzSign(ball.vy) * Math.cos(nAng) * spNow;
              } else {
                const nAng = Math.max(0, ang - Tuning.antiStall.nudgeDeg * DEG);
                ball.vx = nzSign(ball.vx) * Math.sin(nAng) * spNow;
                ball.vy = nzSign(ball.vy) * Math.cos(nAng) * spNow;
                this.postNudgeMsLeft = Tuning.antiStall.postNudgeWatchMs;
              }
              this.stats.nudges++;
            }
          } else {
            this.stuckMs = 0;
          }
        }
      }

      const targetSp = this.effectiveSpeed(ball);
      const curMag = Math.hypot(ball.vx, ball.vy);
      if (curMag > 0 && Math.abs(curMag - targetSp) > 0.1) {
        const sc = targetSp / curMag;
        ball.vx *= sc;
        ball.vy *= sc;
      }
      const sStr =
        this.noBreakMs > Tuning.antiStall.stallAssist.afterNoBreakMs
          ? Math.min(1, (this.noBreakMs - Tuning.antiStall.stallAssist.afterNoBreakMs) / Tuning.antiStall.stallAssist.rampMs)
          : 0;
      const eStr =
        aliveCount > 0 &&
        aliveCount <= Tuning.antiStall.endgameAssist.maxBricks &&
        this.noBreakMs > Tuning.antiStall.endgameAssist.afterNoBreakMs
          ? Math.min(
              1,
              (this.noBreakMs - Tuning.antiStall.endgameAssist.afterNoBreakMs) /
                Tuning.antiStall.endgameAssist.rampMs,
            )
          : 0;
      const pull =
        sStr > 0
          ? Tuning.antiStall.stallAssist.pullPerSec * sStr * DT
          : eStr > 0
            ? Tuning.antiStall.endgameAssist.pullPerSec * eStr * DT
            : 0;
      if (pull > 0) {
        let nearest = null;
        let bestD = Infinity;
        for (const br of this.bricks) {
          if (!br.alive || !br.breakable) continue;
          const d = Math.hypot(br.x + br.w / 2 - ball.x, br.y + br.h / 2 - ball.y);
          if (d < bestD) {
            bestD = d;
            nearest = br;
          }
        }
        if (nearest) {
          const st = steerVelocity(ball.vx, ball.vy, ball.x, ball.y, nearest.x + nearest.w / 2, nearest.y + nearest.h / 2, pull);
          ball.vx = st.x;
          ball.vy = st.y;
        }
      }

      const maxDelta = Math.max(Math.abs(ball.vx), Math.abs(ball.vy)) * DT;
      const steps = Math.max(1, Math.ceil(maxDelta / Tuning.ball.substepMinPixels));
      const subDt = DT / steps;

      let drained = false;
      for (let s = 0; s < steps; s++) {
        const prevX = ball.x;
        const prevY = ball.y;
        ball.x += ball.vx * subDt;
        ball.y += ball.vy * subDt;

        if (ball.x - ball.radius <= this.wallLeft && ball.vx < 0) {
          ball.x = this.wallLeft + ball.radius;
          ball.vx = -ball.vx;
          this.stats.wallHits++;
        } else if (ball.x + ball.radius >= this.wallRight && ball.vx > 0) {
          ball.x = this.wallRight - ball.radius;
          ball.vx = -ball.vx;
          this.stats.wallHits++;
        }
        if (ball.y - ball.radius <= this.wallTop && ball.vy < 0) {
          ball.y = this.wallTop + ball.radius;
          ball.vy = -ball.vy;
          this.stats.wallHits++;
        }

        const overlapsX = ball.x + ball.radius > pLeft && ball.x - ball.radius < pRight;
        const overlapsY = ball.y + ball.radius > pTop && ball.y - ball.radius < pBottom;
        if (overlapsX && overlapsY && ball.y >= prevY && ball.vy > 0) {
          const off = clamp((ball.x - this.paddle.x) / (this.paddle.width / 2), -1, 1);
          const jitter = (this.rand() * 2 - 1) * Tuning.paddle.bounceJitterDeg;
          const dir = paddleReflect(off, jitter);
          const sp = Math.max(Tuning.ball.minSpeed, this.effectiveSpeed(ball));
          const c = ensureMinVertical(dir.x * sp, dir.y * sp, sp);
          ball.vx = c.vx;
          ball.vy = c.vy;
          ball.y = pTop - ball.radius - 0.5;
          this.stats.paddleHits++;
        }

        for (const br of this.bricks) {
          if (!br.alive) continue;
          const bL = br.x;
          const bR = br.x + br.w;
          const bT = br.y;
          const bB = br.y + br.h;
          if (
            ball.x + ball.radius <= bL ||
            ball.x - ball.radius >= bR ||
            ball.y + ball.radius <= bT ||
            ball.y - ball.radius >= bB
          ) {
            continue;
          }
          this.stats.brickHits++;
          const throughActive = this.timers.through > 0 && br.breakable;
          if (!throughActive) {
            const refl = brickReflect(prevX, prevY, ball.x, ball.y, ball.vx, ball.vy, bL, bT, bR, bB, ball.radius);
            ball.x += refl.pushX;
            ball.y += refl.pushY;
            const sp = Math.max(Tuning.ball.minSpeed, this.effectiveSpeed(ball));
            const cleaned = ensureMinVertical(refl.vx, refl.vy, sp);
            let outVx = cleaned.vx;
            let outVy = cleaned.vy;
            if (br.kind === 'deflector') {
              const dSp = Math.hypot(outVx, outVy);
              outVx = (outVx >= 0 ? 1 : -1) * dSp * Math.SQRT1_2;
              outVy = (outVy >= 0 ? 1 : -1) * dSp * Math.SQRT1_2;
            }
            ball.vx = outVx;
            ball.vy = outVy;
          }
          if (br.breakable) {
            let dmg = 1;
            if (this.chargedReady) {
              dmg = 3;
              this.chargedReady = false;
              this.chargedCount = 0;
            } else {
              this.chargedCount++;
              if (this.chargedCount >= Tuning.ball.chargedThreshold) {
                this.chargedReady = true;
              }
            }
            br.hp -= dmg;
            if (br.hp <= 0) this.destroyBrick(br, true);
            else this.noBreakMs = 0;
          } else if (br.kind === 'bumper') {
            this.score += br.score;
            ball.natural = clamp(ball.natural * 1.3, Tuning.ball.minSpeed, Tuning.ball.maxSpeed * this.levelDef.ballSpeedMul);
          }
          break;
        }

        if (ball.y - ball.radius > this.floorY) {
          drained = true;
          break;
        }
      }
      if (!drained) survivors.push(ball);
    }

    this.balls = survivors;

    const nextCaps = [];
    for (const c of this.capsules) {
      if (!c.alive) continue;
      c.y += Tuning.powerups.speed * DT;
      const hitX = c.x + c.w / 2 > pLeft && c.x - c.w / 2 < pRight;
      const hitY = c.y + c.h / 2 > pTop && c.y - c.h / 2 < pBottom;
      if (hitX && hitY) {
        this.applyPowerUp(c.kind);
        c.alive = false;
        continue;
      }
      if (c.y - c.h / 2 < this.floorY) nextCaps.push(c);
    }
    this.capsules = nextCaps;

    if (this.aliveBreakableCount() === 0) {
      const bonus = Tuning.score.levelClearBonus + this.lives * Tuning.score.perLifeRemainingBonus;
      this.score += bonus;
      this.chain = 0;
      this.solved = true;
      this.phase = 'cleared';
      return;
    }

    if (this.balls.length === 0) {
      this.stats.drains++;
      this.lives--;
      this.chain = 0;
      this.lastBreakAt = -Infinity;
      this.chargedCount = 0;
      this.chargedReady = false;
      if (this.lives <= 0) {
        this.phase = 'gameover';
        return;
      }
      this.balls = [this.makeAttachedBall(0)];
    }
  }

  stateSnapshot() {
    const round = (v) => Math.round(v * 1000) / 1000;
    return {
      tick: this.tick,
      phase: this.phase,
      solved: this.solved,
      score: this.score,
      lives: this.lives,
      chain: this.chain,
      max_chain: this.maxChain,
      bricks_cleared: this.bricksCleared,
      bricks_total: this.totalBreakable,
      paddle_x: round(this.paddle.x),
      paddle_w: round(this.paddle.width),
      balls: this.balls.map((b) => ({
        x: round(b.x),
        y: round(b.y),
        vx: round(b.vx),
        vy: round(b.vy),
        attached: b.attached,
      })),
    };
  }
}

function predictIntercept(ball, targetY, wallLeft, wallRight, wallTop) {
  let x = ball.x;
  let y = ball.y;
  let vx = ball.vx;
  let vy = ball.vy;
  const r = ball.radius;
  const dt = 1 / 60;
  for (let i = 0; i < 240; i++) {
    x += vx * dt;
    y += vy * dt;
    if (x - r <= wallLeft && vx < 0) {
      x = wallLeft + r;
      vx = -vx;
    } else if (x + r >= wallRight && vx > 0) {
      x = wallRight - r;
      vx = -vx;
    }
    if (y - r <= wallTop && vy < 0) {
      y = wallTop + r;
      vy = -vy;
    }
    if (y + r >= targetY && vy > 0) {
      return { x, ticks: i + 1 };
    }
  }
  return { x: ball.x, ticks: 240 };
}

export function baselinePolicy(env) {
  const attached = env.balls.find((b) => b.attached);
  if (attached) {
    return { left: false, right: false, launch: true };
  }
  let danger = env.balls[0];
  for (const b of env.balls) {
    if (b.vy > 0 && (!danger || danger.vy <= 0 || b.y > danger.y)) {
      danger = b;
    } else if (danger.vy <= 0 && b.y > danger.y) {
      danger = b;
    }
  }
  const dx = danger.x - env.paddle.x;
  return {
    left: dx < -8,
    right: dx > 8,
    launch: false,
  };
}

export function makeParameterizedTas(cfg) {
  return (env) => {
    const attached = env.balls.find((b) => b.attached);
    if (attached) {
      if (cfg.serveBias === 0) return { left: false, right: env.tick % 3 === 0, launch: true };
      return { left: cfg.serveBias < 0, right: cfg.serveBias > 0, launch: true };
    }

    const pTop = env.paddle.y - env.paddle.height / 2;
    let primaryBall = null;
    let bestT = Infinity;
    for (const b of env.balls) {
      const pred = predictIntercept(b, pTop, env.wallLeft, env.wallRight, env.wallTop);
      if (pred.ticks < bestT) {
        bestT = pred.ticks;
        primaryBall = { ball: b, predX: pred.x, ticks: pred.ticks };
      }
    }

    let targetPaddleX = primaryBall ? primaryBall.predX : env.paddle.x;

    if (primaryBall && primaryBall.ticks <= 55) {
      const alive = env.bricks.filter((b) => b.alive && b.breakable);
      if (alive.length > 0) {
        let targetBrick = null;
        let bestScore = -Infinity;
        for (const b of alive) {
          const bx = b.x + b.w / 2;
          const by = b.y + b.h / 2;
          const horizDist = Math.abs(bx - primaryBall.predX);
          const priority =
            (b.kind === 'special' ? 600 : 0) +
            (b.kind === 'bomb' ? 400 : 0) +
            b.score * 1.5 -
            b.hp * 20 +
            by * 0.7 -
            horizDist * 0.35;
          if (priority > bestScore) {
            bestScore = priority;
            targetBrick = { x: bx, y: by };
          }
        }
        if (targetBrick) {
          const dx = targetBrick.x - primaryBall.predX;
          const dy = pTop - targetBrick.y;
          if (dy > 20) {
            const desiredAngle = Math.atan2(dx, dy) + cfg.angleBias;
            const normOffset = clamp(desiredAngle / Tuning.paddle.maxBounceAngle, -0.85, 0.85);
            const maxShift = env.paddle.width * 0.42;
            targetPaddleX = primaryBall.predX - normOffset * maxShift;
          }
        }
      }
    }

    if (cfg.capWeight > 0 && (!primaryBall || primaryBall.ticks > 25)) {
      let bestCap = null;
      let bestCapY = -1;
      for (const c of env.capsules) {
        if (c.alive && c.positive && c.y > bestCapY) {
          const dist = Math.abs(c.x - env.paddle.x);
          const timeToFloor = (env.paddle.y - c.y) / Tuning.powerups.speed;
          const reachTime = dist / env.paddle.speed;
          if (timeToFloor > 0 && reachTime < timeToFloor * 0.92) {
            bestCapY = c.y;
            bestCap = c;
          }
        }
      }
      if (bestCap) targetPaddleX = bestCap.x;
    }

    if (cfg.dodgeNeg && primaryBall && primaryBall.ticks > 24) {
      for (const c of env.capsules) {
        if (!c.alive || c.positive) continue;
        if (c.y > env.paddle.y - 220 && Math.abs(c.x - targetPaddleX) < env.paddle.width * 0.55) {
          const nudge = c.x >= env.paddle.x ? -70 : 70;
          targetPaddleX = clamp(
            c.x + nudge,
            env.wallLeft + env.paddle.width / 2,
            env.wallRight - env.paddle.width / 2,
          );
        }
      }
    }

    targetPaddleX = clamp(
      targetPaddleX,
      env.wallLeft + env.paddle.width / 2,
      env.wallRight - env.paddle.width / 2,
    );
    const diff = targetPaddleX - env.paddle.x;
    return {
      left: diff < -6,
      right: diff > 6,
      launch: false,
    };
  };
}

function sha256Hex(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

function runWithPolicyFn(levelId, seed, policyFn, maxTicks = 12000) {
  const env = new BrickstormEnv(levelId, seed);
  const actions = [];
  const prev = { left: false, right: false, launch: false };
  const t0 = Date.now();

  for (let i = 0; i < maxTicks && env.phase === 'live'; i++) {
    const inp = policyFn(env);
    for (const ctrl of ['left', 'right', 'launch']) {
      if (inp[ctrl] !== prev[ctrl]) {
        actions.push({ tick: env.tick, action: inp[ctrl] ? 'press' : 'release', control: ctrl });
        prev[ctrl] = inp[ctrl];
      }
    }
    env.step(inp);
  }
  for (const ctrl of ['left', 'right', 'launch']) {
    if (prev[ctrl]) {
      actions.push({ tick: env.tick, action: 'release', control: ctrl });
    }
  }

  const elapsedMs = Date.now() - t0;
  const finalState = env.stateSnapshot();
  const actionsSha = sha256Hex(JSON.stringify(actions));
  const stateSha = sha256Hex(JSON.stringify(finalState));
  const detHash = sha256Hex(`${actionsSha}|${stateSha}|${env.score}|${env.tick}`);
  return { env, actions, finalState, actionsSha, stateSha, detHash, elapsedMs };
}

function searchBestTas(levelId, seed) {
  let best = null;
  let bestCfg = null;
  for (const serveBias of [-1, 0, 1]) {
    for (const angleBias of [-0.35, -0.2, -0.1, 0, 0.1, 0.2, 0.35]) {
      for (const capWeight of [0, 1]) {
        for (const dodgeNeg of [false, true]) {
          const cfg = { serveBias, angleBias, capWeight, dodgeNeg };
          const r = runWithPolicyFn(levelId, seed, makeParameterizedTas(cfg));
          if (
            !best ||
            r.env.score > best.env.score ||
            (r.env.score === best.env.score && r.env.tick < best.env.tick)
          ) {
            best = r;
            bestCfg = cfg;
          }
        }
      }
    }
  }
  return { best, bestCfg };
}

function runSuite(outDir) {
  const configs = [
    { levelId: 1, seed: 1 },
    { levelId: 2, seed: 42 },
    { levelId: 3, seed: 1337 },
    { levelId: 5, seed: 2026 },
  ];
  const policies = [
    { key: 'baseline', agentId: 'baseline_center_tracker' },
    { key: 'tas', agentId: 'tas_intercept_spin_search' },
  ];

  fs.mkdirSync(outDir, { recursive: true });
  const results = [];

  for (const cfg of configs) {
    for (const pol of policies) {
      let r1, r2, tasCfg = null;
      if (pol.key === 'tas') {
        const s = searchBestTas(cfg.levelId, cfg.seed);
        r1 = s.best;
        tasCfg = s.bestCfg;
        r2 = runWithPolicyFn(cfg.levelId, cfg.seed, makeParameterizedTas(tasCfg));
      } else {
        r1 = runWithPolicyFn(cfg.levelId, cfg.seed, baselinePolicy);
        r2 = runWithPolicyFn(cfg.levelId, cfg.seed, baselinePolicy);
      }

      const verified =
        r1.detHash === r2.detHash &&
        r1.actionsSha === r2.actionsSha &&
        r1.stateSha === r2.stateSha &&
        r1.env.score === r2.env.score &&
        r1.env.tick === r2.env.tick;

      if (!verified) {
        throw new Error(`Determinism check FAILED for level${cfg.levelId}_seed${cfg.seed}_${pol.key}`);
      }

      const levelTag = `level${cfg.levelId}_seed${cfg.seed}_${pol.key}`;
      const filename = `${GAME_ID}_${levelTag}.json`;
      const payload = {
        schema_version: '1.0',
        game_id: GAME_ID,
        commit_sha: UPSTREAM_COMMIT,
        level_id: levelTag,
        rng_seed: cfg.seed,
        tick_rate_hz: TICK_RATE_HZ,
        actions: r1.actions,
        final_score: r1.env.score,
        frames_or_moves: r1.env.tick,
        metric_label: 'brickstorm_score (higher_is_better)',
        higher_is_better: true,
        determinism_hash: r1.detHash,
        agent_id: pol.agentId,
        verified_at: new Date().toISOString(),
        verified_double_run: true,
        notes: `${UPSTREAM_REPO} headless TS level=${cfg.levelId} (${r1.env.levelDef.name}) seed=${cfg.seed} policy=${pol.agentId} 60Hz (score=${r1.env.score}, cleared=${r1.env.bricksCleared}/${r1.env.totalBreakable}, solved=${r1.env.solved}, lives=${r1.env.lives}, max_chain=${r1.env.maxChain}, events=${r1.actions.length}). Double-run verified on pro5kvrdma2.`,
        extra: {
          upstream_repo: UPSTREAM_REPO,
          license: LICENSE,
          policy: pol.agentId,
          tas_params: tasCfg,
          level: cfg.levelId,
          level_name: r1.env.levelDef.name,
          seed: cfg.seed,
          solved: r1.env.solved,
          phase: r1.env.phase,
          bricks_cleared: r1.env.bricksCleared,
          bricks_total: r1.env.totalBreakable,
          lives_remaining: r1.env.lives,
          max_chain: r1.env.maxChain,
          action_events: r1.actions.length,
          actions_sha256: r1.actionsSha,
          state_sha256: r1.stateSha,
          stats: r1.env.stats,
          final_state: r1.finalState,
          elapsed_ms: r1.elapsedMs,
        },
      };

      fs.writeFileSync(path.join(outDir, filename), JSON.stringify(payload, null, 2) + '\n');
      results.push({
        file: filename,
        level_id: cfg.levelId,
        level_name: r1.env.levelDef.name,
        seed: cfg.seed,
        policy: pol.key,
        agent_id: pol.agentId,
        tas_params: tasCfg,
        final_score: r1.env.score,
        frames: r1.env.tick,
        bricks_cleared: r1.env.bricksCleared,
        bricks_total: r1.env.totalBreakable,
        solved: r1.env.solved,
        lives: r1.env.lives,
        max_chain: r1.env.maxChain,
        action_events: r1.actions.length,
        verified_double_run: verified,
        determinism_hash: r1.detHash,
        actions_sha256: r1.actionsSha,
        state_sha256: r1.stateSha,
        elapsed_ms: r1.elapsedMs,
      });
    }
  }

  const summary = {
    game_id: GAME_ID,
    upstream_repo: UPSTREAM_REPO,
    commit_sha: UPSTREAM_COMMIT,
    license: LICENSE,
    tick_rate_hz: TICK_RATE_HZ,
    metric_label: 'brickstorm_score (higher_is_better)',
    generated_at: new Date().toISOString(),
    runs: results,
  };
  fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log(JSON.stringify(summary, null, 2));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const outDir = process.argv[2] || './out';
  runSuite(outDir);
}
