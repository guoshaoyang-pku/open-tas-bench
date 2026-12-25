#!/usr/bin/env node
/**
 * open-tas-bench adapter: ext_js_retro_replicas
 * Upstream: https://github.com/BiosSystem/retro-game-replicas
 * Commit:   9fb908cd2448e809b28f1d5639b0a383cc4c09b0 (MIT)
 *
 * Adapts the 3 cleanest, most deterministic non-Snake arcade replicas:
 *   1. breakout  (Neon Breaker — src/games/breakout/BreakoutSystems.ts + NeonBreakoutScene.ts)
 *   2. frogger   (Froggie Crosser — src/scenes/FroggerScene.ts; 0 RNG calls upstream)
 *   3. tetris    (Pulse Stack — src/scenes/TetrisScene.ts; single RNG call seeded via Mulberry32)
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const GAME_ID = "ext_js_retro_replicas";
export const COMMIT_SHA = "9fb908cd2448e809b28f1d5639b0a383cc4c09b0";
export const UPSTREAM_REPO = "https://github.com/BiosSystem/retro-game-replicas";
export const TICK_RATE_HZ = 60;
const DT = 1 / TICK_RATE_HZ;

function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// =====================================================================
// 1. BREAKOUT (verbatim math from src/games/breakout/BreakoutSystems.ts)
// =====================================================================
function xorshift32(seed) {
  let state = (seed | 0) || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

export function reflectFromPaddle(ballX, paddleX, paddleWidth, paddleVelocity, speed) {
  const hit = clamp((ballX - paddleX) / Math.max(1, paddleWidth / 2), -1, 1);
  const spin = clamp(paddleVelocity / 500, -1, 1) * 0.32;
  const horizontal = clamp(hit * 0.82 + spin, -0.92, 0.92);
  const vertical = -Math.sqrt(Math.max(0.1536, 1 - horizontal * horizontal));
  return { vx: horizontal * speed, vy: vertical * speed, hit, spin };
}

export function generateBrickField(stage, campaignSeed = 0x42524b) {
  const safeStage = Math.max(1, Math.floor(stage));
  const random = xorshift32(campaignSeed ^ Math.imul(safeStage, 0x9e3779b1));
  const rows = Math.min(9, 5 + Math.floor(safeStage / 3));
  const columns = 9;
  const dropsList = ["LASER", "MULTI", "STICKY", "SLOW"];
  const bricks = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const wall = safeStage >= 4 && (column + row * 3 + safeStage) % 13 === 0;
      const boss = safeStage % 5 === 0 && row === 0 && column === Math.floor(columns / 2);
      const hp = boss
        ? Math.min(12, 6 + safeStage)
        : wall
          ? 999
          : Math.min(3, 1 + Math.floor((safeStage + row) / 5));
      const drop =
        !wall && !boss && random() < Math.min(0.22, 0.08 + safeStage * 0.008)
          ? dropsList[Math.floor(random() * dropsList.length)]
          : null;
      bricks.push({
        column,
        row,
        x: 64 + column * 64,
        y: 88 + row * 25,
        w: boss ? 58 * 1.45 : 58,
        h: boss ? 18 * 1.15 : 18,
        hp,
        maxHp: hp,
        kind: boss ? "BOSS" : wall ? "WALL" : "NORMAL",
        drop,
        active: true,
      });
    }
  }
  return { stage: safeStage, rows, columns, bricks };
}

export class BreakoutEnv {
  constructor({ stage = 1, seed = 1, maxTicks = 4500, ballSpeed = 330 } = {}) {
    this.initStage = stage;
    this.seed = seed;
    this.maxTicks = maxTicks;
    this.ballSpeed = ballSpeed;
    this.paddleSpeed = 430;
    this.paddleW = 108;
    this.paddleH = 16;
    this.paddleY = 442;
    this.ballR = 7;
    this.reset();
  }

  reset() {
    this.tick = 0;
    this.score = 0;
    this.stage = this.initStage;
    this.lives = 3;
    this.paddleX = 320;
    this.paddleVx = 0;
    this.done = false;
    this.cleared = false;
    this.laserUntil = 0;
    this.stickyUntil = 0;
    this.slowUntil = 0;
    this.laserCooldown = 0;
    this.bricksCleared = 0;
    this.drops = [];
    this.lasers = [];
    this.balls = [
      { x: 320, y: 410, vx: this.ballSpeed * 0.45, vy: -this.ballSpeed, stuck: false, stickOffset: 0 },
    ];
    this.bricks = generateBrickField(this.stage, 0x42524b ^ (this.seed * 2654435761)).bricks;
    return this.state();
  }

  _spawnStage() {
    this.bricks = generateBrickField(this.stage, 0x42524b ^ (this.seed * 2654435761)).bricks;
    this.balls = [
      { x: this.paddleX, y: 410, vx: this.ballSpeed * 0.45, vy: -this.ballSpeed, stuck: false, stickOffset: 0 },
    ];
    this.drops = [];
    this.lasers = [];
  }

  step(action = { move: 0, fire: false }) {
    if (this.done) return this.state();
    this.tick++;
    const move = action.move === -1 ? -1 : action.move === 1 ? 1 : 0;
    const fire = Boolean(action.fire);
    this.paddleVx = move * this.paddleSpeed;
    this.paddleX = clamp(this.paddleX + this.paddleVx * DT, this.paddleW / 2, 640 - this.paddleW / 2);

    if (this.laserCooldown > 0) this.laserCooldown--;
    if (fire) {
      for (const b of this.balls) {
        if (b.stuck) {
          b.stuck = false;
          b.vx = this.ballSpeed * 0.35 * (move || 1);
          b.vy = -this.ballSpeed;
        }
      }
      if (this.tick < this.laserUntil && this.laserCooldown === 0) {
        this.lasers.push({ x: this.paddleX - 24, y: this.paddleY - 12, vy: -520 });
        this.lasers.push({ x: this.paddleX + 24, y: this.paddleY - 12, vy: -520 });
        this.laserCooldown = 14;
      }
    }

    const speedMul = this.tick < this.slowUntil ? 0.68 : 1.0;

    // Lasers
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      l.y += l.vy * DT;
      if (l.y < 0) {
        this.lasers.splice(i, 1);
        continue;
      }
      for (const br of this.bricks) {
        if (!br.active) continue;
        if (Math.abs(l.x - br.x) <= br.w / 2 + 2 && Math.abs(l.y - br.y) <= br.h / 2 + 6) {
          this._damageBrick(br);
          this.lasers.splice(i, 1);
          break;
        }
      }
    }

    // Drops
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.y += 115 * DT;
      if (d.y > 500) {
        this.drops.splice(i, 1);
        continue;
      }
      if (
        Math.abs(d.x - this.paddleX) <= this.paddleW / 2 + 11 &&
        Math.abs(d.y - this.paddleY) <= this.paddleH / 2 + 11
      ) {
        if (d.type === "LASER") this.laserUntil = this.tick + 12 * TICK_RATE_HZ;
        else if (d.type === "STICKY") this.stickyUntil = this.tick + 12 * TICK_RATE_HZ;
        else if (d.type === "SLOW") this.slowUntil = this.tick + 7 * TICK_RATE_HZ;
        else if (d.type === "MULTI" && this.balls.length < 4) {
          const orig = this.balls[0];
          if (orig) {
            this.balls.push({
              x: orig.x,
              y: orig.y,
              vx: -orig.vx || this.ballSpeed * 0.55,
              vy: orig.vy || -this.ballSpeed,
              stuck: false,
              stickOffset: 0,
            });
          }
        }
        this.score += 50;
        this.drops.splice(i, 1);
      }
    }

    // Balls
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      if (b.stuck) {
        b.x = this.paddleX + b.stickOffset;
        b.y = this.paddleY - this.paddleH / 2 - this.ballR;
        continue;
      }
      b.x += b.vx * speedMul * DT;
      b.y += b.vy * speedMul * DT;

      if (b.x - this.ballR < 0) {
        b.x = this.ballR;
        b.vx = Math.abs(b.vx);
      } else if (b.x + this.ballR > 640) {
        b.x = 640 - this.ballR;
        b.vx = -Math.abs(b.vx);
      }
      if (b.y - this.ballR < 0) {
        b.y = this.ballR;
        b.vy = Math.abs(b.vy);
      }

      // Paddle collision
      if (
        b.vy > 0 &&
        b.y + this.ballR >= this.paddleY - this.paddleH / 2 &&
        b.y - this.ballR <= this.paddleY + this.paddleH / 2 &&
        Math.abs(b.x - this.paddleX) <= this.paddleW / 2 + this.ballR
      ) {
        b.y = this.paddleY - this.paddleH / 2 - this.ballR;
        if (this.tick < this.stickyUntil) {
          b.stuck = true;
          b.stickOffset = clamp(b.x - this.paddleX, -42, 42);
        } else {
          const ref = reflectFromPaddle(b.x, this.paddleX, this.paddleW, this.paddleVx, this.ballSpeed);
          b.vx = ref.vx;
          b.vy = ref.vy;
        }
      }

      // Brick collisions
      for (const br of this.bricks) {
        if (!br.active) continue;
        const hw = br.w / 2 + this.ballR;
        const hh = br.h / 2 + this.ballR;
        const dx = b.x - br.x;
        const dy = b.y - br.y;
        if (Math.abs(dx) <= hw && Math.abs(dy) <= hh) {
          const ox = hw - Math.abs(dx);
          const oy = hh - Math.abs(dy);
          if (ox < oy) {
            b.x += dx > 0 ? ox : -ox;
            b.vx = -b.vx;
          } else {
            b.y += dy > 0 ? oy : -oy;
            b.vy = -b.vy;
          }
          if (Math.abs(b.vy) < this.ballSpeed * 0.3) {
            b.vy = (b.vy < 0 ? -1 : 1) * this.ballSpeed * 0.45;
          }
          this._damageBrick(br);
          break;
        }
      }

      if (b.y > 495) {
        this.balls.splice(i, 1);
      }
    }

    if (this.balls.length === 0) {
      this.lives--;
      if (this.lives <= 0) {
        this.done = true;
      } else {
        this.balls.push({
          x: this.paddleX,
          y: 410,
          vx: this.ballSpeed * 0.45,
          vy: -this.ballSpeed,
          stuck: false,
          stickOffset: 0,
        });
      }
    }

    if (this.tick >= this.maxTicks) {
      this.done = true;
    }
    return this.state();
  }

  _damageBrick(br) {
    if (br.kind === "WALL") return;
    br.hp -= 1;
    if (br.hp > 0) return;
    br.active = false;
    this.bricksCleared++;
    if (br.drop) {
      this.drops.push({ x: br.x, y: br.y, type: br.drop });
    }
    this.score += br.kind === "BOSS" ? 1000 : 25 * this.stage;
    const remaining = this.bricks.some((b) => b.active && b.kind !== "WALL");
    if (!remaining) {
      this.cleared = true;
      this.stage += 1;
      this.score += 500;
      this._spawnStage();
    }
  }

  state() {
    const destructibleRemaining = this.bricks.filter((b) => b.active && b.kind !== "WALL").length;
    return {
      tick: this.tick,
      score: this.score,
      stage: this.stage,
      lives: this.lives,
      paddleX: Math.round(this.paddleX * 1000) / 1000,
      balls: this.balls.map((b) => ({
        x: Math.round(b.x * 100) / 100,
        y: Math.round(b.y * 100) / 100,
        vx: Math.round(b.vx * 100) / 100,
        vy: Math.round(b.vy * 100) / 100,
      })),
      destructibleRemaining,
      bricksCleared: this.bricksCleared,
      cleared: this.cleared,
      done: this.done,
    };
  }
}

function solveBreakoutBaseline(cfg) {
  const env = new BreakoutEnv(cfg);
  const actions = [];
  while (!env.done) {
    // Naive idle/gentle drift baseline
    const move = env.tick % 120 < 40 ? 1 : env.tick % 120 < 80 ? -1 : 0;
    const act = { move, fire: false };
    env.step(act);
    actions.push({ t: env.tick - 1, move: act.move, fire: act.fire });
  }
  return { env, actions };
}

function solveBreakoutTas(cfg) {
  const env = new BreakoutEnv(cfg);
  const actions = [];
  let lastBricks = 0;
  let stallTicks = 0;
  let sweepPhase = 0;
  while (!env.done) {
    if (env.bricksCleared > lastBricks) { lastBricks = env.bricksCleared; stallTicks = 0; } else { stallTicks++; }
    if (stallTicks > 90 && stallTicks % 90 === 0) sweepPhase++;
    // Pick lowest descending ball (or nearest ball to paddle)
    let targetBall = env.balls[0];
    let bestUrgency = -Infinity;
    for (const b of env.balls) {
      const urg = (b.vy > 0 ? 1000 : 0) + b.y;
      if (urg > bestUrgency) {
        bestUrgency = urg;
        targetBall = b;
      }
    }

    let aimX = targetBall ? targetBall.x : 320;
    // Predict wall-bounced landing x if ball is descending
    if (targetBall && targetBall.vy > 0) {
      const speedMul = env.tick < env.slowUntil ? 0.68 : 1.0;
      const tToPaddle = Math.max(0, (env.paddleY - env.paddleH / 2 - env.ballR - targetBall.y) / (targetBall.vy * speedMul));
      let predX = targetBall.x + targetBall.vx * speedMul * tToPaddle;
      while (predX < 7 || predX > 633) {
        if (predX < 7) predX = 14 - predX;
        if (predX > 633) predX = 1266 - predX;
      }
      // Subtle spin offset aimed toward centroid of active destructible bricks
      const active = env.bricks.filter((br) => br.active && br.kind !== "WALL");
      if (active.length > 0 && env.tick >= env.stickyUntil) {
        const focus = active[sweepPhase % active.length];
        const cx = stallTicks > 90 ? focus.x : active.reduce((s, br) => s + br.x, 0) / active.length;
        const desiredDir = clamp((cx - predX) / 260, -0.78, 0.78);
        const offset = desiredDir * 44 + (stallTicks > 180 ? ((sweepPhase % 2 === 0 ? 1 : -1) * 18) : 0);
        aimX = clamp(predX - offset, env.paddleW / 2, 640 - env.paddleW / 2);
      } else {
        aimX = predX;
      }
    } else if (env.drops.length > 0) {
      const d = env.drops.reduce((a, b) => (a.y > b.y ? a : b));
      aimX = d.x;
    }

    const dx = aimX - env.paddleX;
    const move = dx > 6 ? 1 : dx < -6 ? -1 : 0;
    const fire = env.balls.some((b) => b.stuck) || env.tick < env.laserUntil;
    const act = { move, fire };
    env.step(act);
    actions.push({ t: env.tick - 1, move: act.move, fire: act.fire });
  }
  return { env, actions };
}

// =====================================================================
// 2. FROGGER (verbatim constants from src/scenes/FroggerScene.ts; 0 RNG)
// =====================================================================
const FROG_DIFF_MULT = { EASY: 0.7, NORMAL: 1.0, HARD: 1.4, EXPERT: 2.0 };
const FROG_ROAD = [
  { y: 400, speed: -120 },
  { y: 368, speed: 150 },
  { y: 336, speed: -90 },
  { y: 304, speed: 200 },
  { y: 272, speed: -160 },
];
const FROG_RIVER = [
  { y: 232, speed: 110, w: 90 },
  { y: 200, speed: -140, w: 120 },
  { y: 168, speed: 180, w: 80 },
  { y: 136, speed: -100, w: 150 },
  { y: 104, speed: 130, w: 100 },
  { y: 72, speed: -170, w: 90 },
];

export class FroggerEnv {
  constructor({ difficulty = "NORMAL", maxTicks = 2400 } = {}) {
    this.difficulty = difficulty;
    this.speedMult = FROG_DIFF_MULT[difficulty] ?? 1.0;
    this.maxTicks = maxTicks;
    this.reset();
  }

  reset() {
    this.tick = 0;
    this.score = 0;
    this.crossings = 0;
    this.done = false;
    this.deathReason = null;
    this.px = 320;
    this.py = 448;
    this.minY = 448;
    this.hopTicks = 0;
    this.hopDx = 0;
    this.hopDy = 0;
    this.onLogIdx = -1;
    this.cars = [];
    for (const l of FROG_ROAD) {
      for (let i = 0; i < 3; i++) {
        this.cars.push({ x: i * 250, y: l.y, w: 40, h: 20, vx: l.speed * this.speedMult });
      }
    }
    this.logs = [];
    for (const l of FROG_RIVER) {
      for (let i = 0; i < 3; i++) {
        this.logs.push({ x: i * 280, y: l.y, w: l.w, h: 22, vx: l.speed * this.speedMult });
      }
    }
    return this.state();
  }

  clone() {
    const c = new FroggerEnv({ difficulty: this.difficulty, maxTicks: this.maxTicks });
    c.tick = this.tick;
    c.score = this.score;
    c.crossings = this.crossings;
    c.done = this.done;
    c.deathReason = this.deathReason;
    c.px = this.px;
    c.py = this.py;
    c.minY = this.minY;
    c.hopTicks = this.hopTicks;
    c.hopDx = this.hopDx;
    c.hopDy = this.hopDy;
    c.onLogIdx = this.onLogIdx;
    c.cars = this.cars.map((o) => ({ ...o }));
    c.logs = this.logs.map((o) => ({ ...o }));
    return c;
  }

  step(dir = "N") {
    if (this.done) return this.state();
    this.tick++;

    // Initiate hop (100ms = 6 ticks at 60Hz)
    if (this.hopTicks === 0 && dir !== "N") {
      let dx = 0;
      let dy = 0;
      if (dir === "U") dy = -32;
      else if (dir === "D") dy = 32;
      else if (dir === "L") dx = -32;
      else if (dir === "R") dx = 32;
      if (dx !== 0 || dy !== 0) {
        const tx = clamp(this.px + dx, 12, 628);
        const ty = clamp(this.py + dy, 12, 468);
        this.hopDx = (tx - this.px) / 6;
        this.hopDy = (ty - this.py) / 6;
        this.hopTicks = 6;
        this.onLogIdx = -1;
      }
    }

    // Advance cars & logs
    for (const c of this.cars) {
      c.x += c.vx * DT;
      if (c.vx > 0 && c.x > 680) c.x = -40;
      if (c.vx < 0 && c.x < -40) c.x = 680;
    }
    for (const l of this.logs) {
      l.x += l.vx * DT;
      if (l.vx > 0 && l.x > 720) l.x = -80;
      if (l.vx < 0 && l.x < -80) l.x = 720;
    }

    // Advance hop tween
    if (this.hopTicks > 0) {
      this.px += this.hopDx;
      this.py += this.hopDy;
      this.hopTicks--;
      if (this.hopTicks === 0) {
        this.px = Math.round(this.px * 100) / 100;
        this.py = Math.round(this.py * 100) / 100;
        if (this.py < this.minY) {
          this.minY = this.py;
        }
        if (this.py <= 56) {
          this.score += 500;
          this.crossings++;
          this.px = 320;
          this.py = 448;
          this.minY = 448;
          this.onLogIdx = -1;
        }
      }
    } else if (this.onLogIdx >= 0) {
      this.px += this.logs[this.onLogIdx].vx * DT;
      if (this.px < 0 || this.px > 640) {
        this.done = true;
        this.deathReason = "OUT_OF_BOUNDS";
        return this.state();
      }
    }

    // Active collision checks when not mid-hop
    if (this.hopTicks === 0) {
      for (const c of this.cars) {
        if (Math.abs(this.px - c.x) < 12 + c.w / 2 && Math.abs(this.py - c.y) < 12 + c.h / 2) {
          this.done = true;
          this.deathReason = "SPLAT";
          return this.state();
        }
      }
      if (this.py >= 64 && this.py <= 248) {
        let found = -1;
        for (let i = 0; i < this.logs.length; i++) {
          const l = this.logs[i];
          if (Math.abs(this.px - l.x) < 12 + l.w / 2 && Math.abs(this.py - l.y) < 12 + l.h / 2) {
            found = i;
            break;
          }
        }
        if (found === -1) {
          this.done = true;
          this.deathReason = "SPLASH";
          return this.state();
        }
        this.onLogIdx = found;
      }
    }

    if (this.tick >= this.maxTicks) {
      this.done = true;
    }
    return this.state();
  }

  state() {
    return {
      tick: this.tick,
      score: this.score,
      crossings: this.crossings,
      px: Math.round(this.px * 100) / 100,
      py: Math.round(this.py * 100) / 100,
      deathReason: this.deathReason,
      cleared: this.crossings > 0,
      done: this.done,
    };
  }
}

function solveFroggerBaseline(cfg) {
  const env = new FroggerEnv(cfg);
  const actions = [];
  while (!env.done) {
    const dir = env.hopTicks === 0 && env.tick % 12 === 0 ? "U" : "N";
    env.step(dir);
    actions.push({ t: env.tick - 1, dir });
  }
  return { env, actions };
}

function solveFroggerTas(cfg) {
  const env = new FroggerEnv(cfg);
  const actions = [];
  // Receding-horizon lookahead planner evaluating 6-tick hop choices (U, N, L, R, D)
  // with 2-ply safety rollout (survives upcoming frames on the target row/log).
  const dirs = ["U", "N", "L", "R", "D"];
  while (!env.done) {
    let bestDir = "N";
    if (env.hopTicks === 0) {
      let bestScore = -1e12;
      for (const d of dirs) {
        const sim = env.clone();
        const prevCross = sim.crossings;
        sim.step(d);
        let steps = 1;
        while (!sim.done && steps < 18) {
          sim.step("N");
          steps++;
        }
        if (sim.done && sim.deathReason) continue;
        // Prefer crossing immediately, then higher upward progress (smaller y), center x
        let val = (sim.crossings - prevCross) * 100000;
        val += (448 - sim.py) * 10;
        val -= Math.abs(sim.px - 320) * 0.25;
        if (d === "U") val += 35;
        if (d === "D") val -= 25;
        if (d === "L" || d === "R") val += 2;
        if (sim.px < 48 || sim.px > 592) val -= 200;
        // Extra safety check: if staying on river log, check we stay in bounds for 36 more ticks
        if (sim.py >= 64 && sim.py <= 248 && sim.onLogIdx >= 0) {
          const sim2 = sim.clone();
          for (let k = 0; k < 24 && !sim2.done; k++) sim2.step("N");
          if (sim2.done && sim2.deathReason) val -= 500;
        }
        if (val > bestScore) {
          bestScore = val;
          bestDir = d;
        }
      }
    }
    env.step(bestDir);
    actions.push({ t: env.tick - 1, dir: bestDir });
  }
  return { env, actions };
}

// =====================================================================
// 3. TETRIS (verbatim shapes/scoring from src/scenes/TetrisScene.ts)
// =====================================================================
const TETRIS_COLS = 10;
const TETRIS_ROWS = 20;
const TETRIS_SHAPES = [
  { name: "I", s: [[1, 1, 1, 1]], c: 1 },
  { name: "O", s: [[1, 1], [1, 1]], c: 2 },
  { name: "T", s: [[0, 1, 0], [1, 1, 1]], c: 3 },
  { name: "S", s: [[1, 1, 0], [0, 1, 1]], c: 4 },
  { name: "Z", s: [[0, 1, 1], [1, 1, 0]], c: 5 },
  { name: "J", s: [[1, 0, 0], [1, 1, 1]], c: 6 },
  { name: "L", s: [[0, 0, 1], [1, 1, 1]], c: 7 },
];
const TETRIS_LINE_SCORES = [0, 100, 300, 500, 800];

function rotateMatrix(mat) {
  return mat[0].map((_, idx) => mat.map((row) => row[idx]).reverse());
}

function tetrisCollides(grid, shape, x, y) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = x + c;
      const ny = y + r;
      if (nx < 0 || nx >= TETRIS_COLS || ny >= TETRIS_ROWS || (ny >= 0 && grid[ny][nx])) {
        return true;
      }
    }
  }
  return false;
}

export class TetrisEnv {
  constructor({ seed = 1, maxPieces = 80, baseIntervalMs = 800 } = {}) {
    this.seed = seed;
    this.maxPieces = maxPieces;
    this.baseIntervalMs = baseIntervalMs;
    this.reset();
  }

  reset() {
    this.rng = mulberry32(this.seed);
    this.grid = Array.from({ length: TETRIS_ROWS }, () => new Array(TETRIS_COLS).fill(0));
    this.score = 0;
    this.lines = 0;
    this.pieces = 0;
    this.ticks = 0;
    this.dropTimerMs = 0;
    this.dropIntervalMs = this.baseIntervalMs;
    this.done = false;
    this.cleared = false;
    this._spawnPiece();
    return this.state();
  }

  _spawnPiece() {
    const idx = Math.floor(this.rng() * TETRIS_SHAPES.length);
    const pick = TETRIS_SHAPES[idx];
    this.active = {
      name: pick.name,
      x: 3,
      y: 0,
      shape: pick.s.map((r) => [...r]),
      c: pick.c,
    };
    if (tetrisCollides(this.grid, this.active.shape, this.active.x, this.active.y)) {
      this.done = true;
    }
  }

  step(op = "N") {
    if (this.done) return this.state();
    this.ticks++;
    if (op === "L") {
      if (!tetrisCollides(this.grid, this.active.shape, this.active.x - 1, this.active.y)) {
        this.active.x -= 1;
      }
    } else if (op === "R") {
      if (!tetrisCollides(this.grid, this.active.shape, this.active.x + 1, this.active.y)) {
        this.active.x += 1;
      }
    } else if (op === "ROT") {
      const next = rotateMatrix(this.active.shape);
      if (!tetrisCollides(this.grid, next, this.active.x, this.active.y)) {
        this.active.shape = next;
      }
    } else if (op === "D") {
      if (!tetrisCollides(this.grid, this.active.shape, this.active.x, this.active.y + 1)) {
        this.active.y += 1;
      } else {
        this._lockPiece();
        return this.state();
      }
    } else if (op === "DROP") {
      while (!tetrisCollides(this.grid, this.active.shape, this.active.x, this.active.y + 1)) {
        this.active.y += 1;
      }
      this._lockPiece();
      return this.state();
    }

    // Gravity timer
    this.dropTimerMs += 1000 / TICK_RATE_HZ;
    if (this.dropTimerMs > this.dropIntervalMs) {
      this.dropTimerMs = 0;
      if (!tetrisCollides(this.grid, this.active.shape, this.active.x, this.active.y + 1)) {
        this.active.y += 1;
      } else {
        this._lockPiece();
      }
    }
    return this.state();
  }

  _lockPiece() {
    for (let r = 0; r < this.active.shape.length; r++) {
      for (let c = 0; c < this.active.shape[r].length; c++) {
        if (this.active.shape[r][c]) {
          const ny = this.active.y + r;
          const nx = this.active.x + c;
          if (ny >= 0 && ny < TETRIS_ROWS && nx >= 0 && nx < TETRIS_COLS) {
            this.grid[ny][nx] = this.active.c;
          }
        }
      }
    }
    let cleared = 0;
    for (let r = TETRIS_ROWS - 1; r >= 0; r--) {
      if (this.grid[r].every((v) => v !== 0)) {
        this.grid.splice(r, 1);
        this.grid.unshift(new Array(TETRIS_COLS).fill(0));
        cleared++;
        r++;
      }
    }
    if (cleared > 0) {
      this.lines += cleared;
      this.score += TETRIS_LINE_SCORES[cleared];
      this.dropIntervalMs = Math.max(100, this.baseIntervalMs - this.score / 10);
    }
    this.pieces++;
    if (this.pieces >= this.maxPieces) {
      this.done = true;
      this.cleared = true;
      return;
    }
    this._spawnPiece();
  }

  state() {
    let filled = 0;
    for (let r = 0; r < TETRIS_ROWS; r++) for (let c = 0; c < TETRIS_COLS; c++) if (this.grid[r][c]) filled++;
    return {
      ticks: this.ticks,
      score: this.score,
      lines: this.lines,
      pieces: this.pieces,
      filledCells: filled,
      cleared: this.cleared,
      done: this.done,
    };
  }
}

function evalTetrisBoard(grid) {
  const heights = new Array(TETRIS_COLS).fill(0);
  let holes = 0;
  for (let c = 0; c < TETRIS_COLS; c++) {
    let seen = false;
    for (let r = 0; r < TETRIS_ROWS; r++) {
      if (grid[r][c]) {
        if (!seen) {
          heights[c] = TETRIS_ROWS - r;
          seen = true;
        }
      } else if (seen) {
        holes++;
      }
    }
  }
  const aggHeight = heights.reduce((a, b) => a + b, 0);
  let bumpiness = 0;
  for (let c = 0; c < TETRIS_COLS - 1; c++) bumpiness += Math.abs(heights[c] - heights[c + 1]);
  return { aggHeight, holes, bumpiness };
}

function bestTetrisPlacement(grid, baseShape) {
  let best = { rot: 0, x: 3, score: -1e12 };
  let shape = baseShape.map((r) => [...r]);
  for (let rot = 0; rot < 4; rot++) {
    for (let x = -2; x < TETRIS_COLS; x++) {
      if (tetrisCollides(grid, shape, x, 0)) continue;
      let y = 0;
      while (!tetrisCollides(grid, shape, x, y + 1)) y++;
      const g = grid.map((r) => [...r]);
      let valid = true;
      for (let r = 0; r < shape.length; r++) {
        for (let c = 0; c < shape[r].length; c++) {
          if (!shape[r][c]) continue;
          if (y + r < 0 || y + r >= TETRIS_ROWS || x + c < 0 || x + c >= TETRIS_COLS) valid = false;
          else g[y + r][x + c] = 1;
        }
      }
      if (!valid) continue;
      let lines = 0;
      for (let r = TETRIS_ROWS - 1; r >= 0; r--) {
        if (g[r].every((v) => v !== 0)) {
          g.splice(r, 1);
          g.unshift(new Array(TETRIS_COLS).fill(0));
          lines++;
          r++;
        }
      }
      const m = evalTetrisBoard(g);
      // Classic El-Tetris / Dellacherie-inspired weights
      const score = -0.510066 * m.aggHeight + 0.760666 * lines - 0.35663 * m.holes - 0.184483 * m.bumpiness;
      if (score > best.score) best = { rot, x, score };
    }
    shape = rotateMatrix(shape);
  }
  return best;
}

function solveTetrisBaseline(cfg) {
  const env = new TetrisEnv(cfg);
  const actions = [];
  while (!env.done) {
    env.step("DROP");
    actions.push({ t: env.ticks - 1, op: "DROP" });
  }
  return { env, actions };
}

function solveTetrisTas(cfg) {
  const env = new TetrisEnv(cfg);
  const actions = [];
  while (!env.done) {
    const plan = bestTetrisPlacement(env.grid, env.active.shape);
    for (let r = 0; r < plan.rot && !env.done; r++) {
      env.step("ROT");
      actions.push({ t: env.ticks - 1, op: "ROT" });
    }
    let guard = 0;
    while (!env.done && env.active.x > plan.x && guard++ < 10) {
      env.step("L");
      actions.push({ t: env.ticks - 1, op: "L" });
    }
    guard = 0;
    while (!env.done && env.active.x < plan.x && guard++ < 10) {
      env.step("R");
      actions.push({ t: env.ticks - 1, op: "R" });
    }
    if (!env.done) {
      env.step("DROP");
      actions.push({ t: env.ticks - 1, op: "DROP" });
    }
  }
  return { env, actions };
}

// =====================================================================
// Replay Runner + Double-Run Verification
// =====================================================================
function replayRun(replica, cfg, actions) {
  if (replica === "breakout") {
    const env = new BreakoutEnv(cfg);
    for (const a of actions) env.step({ move: a.move, fire: a.fire });
    return env.state();
  }
  if (replica === "frogger") {
    const env = new FroggerEnv(cfg);
    for (const a of actions) env.step(a.dir);
    return env.state();
  }
  if (replica === "tetris") {
    const env = new TetrisEnv(cfg);
    for (const a of actions) env.step(a.op);
    return env.state();
  }
  throw new Error("Unknown replica: " + replica);
}

function makeScenarios() {
  return [
    // Breakout (2 stages / seeds)
    { replica: "breakout", level_id: "breakout_stage1_s1", rng_seed: 1, cfg: { stage: 1, seed: 1, maxTicks: 4500, ballSpeed: 330 } },
    { replica: "breakout", level_id: "breakout_stage4_s2", rng_seed: 2, cfg: { stage: 4, seed: 2, maxTicks: 4500, ballSpeed: 330 } },
    // Frogger (3 difficulties, 0 RNG)
    { replica: "frogger", level_id: "frogger_normal", rng_seed: 0, cfg: { difficulty: "NORMAL", maxTicks: 2400 } },
    { replica: "frogger", level_id: "frogger_hard", rng_seed: 0, cfg: { difficulty: "HARD", maxTicks: 2400 } },
    { replica: "frogger", level_id: "frogger_expert", rng_seed: 0, cfg: { difficulty: "EXPERT", maxTicks: 2400 } },
    // Tetris (3 seeds)
    { replica: "tetris", level_id: "tetris_s1", rng_seed: 1, cfg: { seed: 1, maxPieces: 80, baseIntervalMs: 800 } },
    { replica: "tetris", level_id: "tetris_s2", rng_seed: 2, cfg: { seed: 2, maxPieces: 80, baseIntervalMs: 800 } },
    { replica: "tetris", level_id: "tetris_s3", rng_seed: 3, cfg: { seed: 3, maxPieces: 80, baseIntervalMs: 800 } },
  ];
}

function runSolver(replica, policy, cfg) {
  if (replica === "breakout") return policy === "tas" ? solveBreakoutTas(cfg) : solveBreakoutBaseline(cfg);
  if (replica === "frogger") return policy === "tas" ? solveFroggerTas(cfg) : solveFroggerBaseline(cfg);
  if (replica === "tetris") return policy === "tas" ? solveTetrisTas(cfg) : solveTetrisBaseline(cfg);
  throw new Error("Unknown replica: " + replica);
}

export function runBenchmarkSuite(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const results = [];
  for (const sc of makeScenarios()) {
    for (const policy of ["baseline", "tas"]) {
      const t0 = performance.now();
      const { env, actions } = runSolver(sc.replica, policy, sc.cfg);
      const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;
      const state1 = env.state();
      const state2 = replayRun(sc.replica, sc.cfg, actions);
      const actionsJson = JSON.stringify(actions);
      const state1Json = JSON.stringify(state1);
      const state2Json = JSON.stringify(state2);
      const actionsSha = sha256Hex(actionsJson);
      const stateSha1 = sha256Hex(state1Json);
      const stateSha2 = sha256Hex(state2Json);
      const determinismHash = sha256Hex(`${GAME_ID}|${COMMIT_SHA}|${sc.level_id}|${policy}|${actionsSha}|${stateSha1}`);
      if (stateSha1 !== stateSha2) {
        throw new Error(`Determinism mismatch on ${sc.level_id}_${policy}: ${stateSha1} != ${stateSha2}`);
      }
      const filename = `${GAME_ID}_${sc.level_id}_${policy}.json`;
      const record = {
        schema_version: "1.0",
        game_id: GAME_ID,
        upstream_repo: UPSTREAM_REPO,
        commit_sha: COMMIT_SHA,
        replica: sc.replica,
        level_id: sc.level_id,
        policy,
        rng_seed: sc.rng_seed,
        tick_rate_hz: TICK_RATE_HZ,
        actions,
        frames_or_moves: actions.length,
        final_score: state1.score,
        higher_is_better: true,
        metric_label: "score",
        agent_id: policy === "tas" ? `retro_replicas_${sc.replica}_tas_v1` : `retro_replicas_${sc.replica}_baseline_v1`,
        verified_at: new Date().toISOString(),
        cleared: Boolean(state1.cleared),
        solved: Boolean(state1.cleared),
        final_state: state1,
        actions_sha256: actionsSha,
        state_sha256: stateSha1,
        determinism_hash: determinismHash,
        verified_double_run: true,
        elapsed_ms: elapsedMs,
      };
      fs.writeFileSync(path.join(outDir, filename), JSON.stringify(record, null, 2) + "\n");
      results.push({
        file: filename,
        replica: sc.replica,
        level_id: sc.level_id,
        policy,
        score: state1.score,
        frames: actions.length,
        cleared: Boolean(state1.cleared),
        extra:
          sc.replica === "breakout"
            ? `bricks=${state1.bricksCleared},stage=${state1.stage},lives=${state1.lives}`
            : sc.replica === "frogger"
              ? `crossings=${state1.crossings},end=${state1.deathReason ?? "TIME"}`
              : `lines=${state1.lines},pieces=${state1.pieces}`,
        actions_sha256: actionsSha,
        state_sha256: stateSha1,
        determinism_hash: determinismHash,
        verified_double_run: true,
        elapsed_ms: elapsedMs,
      });
    }
  }
  return results;
}

// CLI entrypoint
if (import.meta.url === `file://${process.argv[1]}`) {
  const outDir = process.argv[2] || "/dev/shm/retro_replicas_work/runs";
  const summaryPath = process.argv[3] || "/dev/shm/retro_replicas_work/summary.json";
  const results = runBenchmarkSuite(outDir);
  fs.writeFileSync(summaryPath, JSON.stringify({ game_id: GAME_ID, commit_sha: COMMIT_SHA, upstream_repo: UPSTREAM_REPO, results }, null, 2) + "\n");
  for (const r of results) {
    console.log(`${r.level_id.padEnd(20)} ${r.policy.padEnd(9)} score=${String(r.score).padStart(5)} frames=${String(r.frames).padStart(4)} cleared=${String(r.cleared).padEnd(5)} ${r.extra}  det=${r.determinism_hash.slice(0, 18)}...`);
  }
  console.log(`\nTOTAL: ${results.length} runs, ${results.filter((r) => r.verified_double_run).length}/${results.length} double-run verified.`);
}
