#!/usr/bin/env node
/**
 * Headless 120 Hz physics adapter for jimmerioles/kaiju-pinball (MIT)
 * Upstream commit: 76491090c53f9d4c23bdbe319b4784d79333a3d2
 *
 * Faithful zero-DOM port of src/game/{config,rng,collision,flippers,city,game}.ts.
 * All gameplay Math.random() calls in game.ts (launchBall, collideWithBlock, scheduleChain)
 * and city.ts are routed through the upstream deterministic makeRng() (FNV-1a + mulberry32).
 *
 * Action bitmask per 120 Hz tick:
 *   bit 0 (1): steer left  (steer = -1)
 *   bit 1 (2): steer right (steer = +1)
 *   bit 2 (4): fire left flipper
 *   bit 3 (8): fire right flipper
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const UPSTREAM_REPO = 'jimmerioles/kaiju-pinball';
export const UPSTREAM_COMMIT = '76491090c53f9d4c23bdbe319b4784d79333a3d2';
export const GAME_ID = 'ext_js_kaiju_pinball';
export const TICK_RATE_HZ = 120;
export const FIXED_STEP = 1 / TICK_RATE_HZ;
export const LEVEL_ID = 'city-90s';

export const TABLE = Object.freeze({
  halfWidth: 11.8,
  topZ: -19,
  bottomZ: 15,
  drainZ: 15.2,
  cell: 2.45,
  columns: 9,
  rows: 13,
  cityXStart: -9.8,
  cityZStart: -16.2,
});

export const BALL = Object.freeze({
  radius: 0.66,
  gravityY: -38,
  gravityZ: 9,
  restitution: 0.46,
  wallRestitution: 0.82,
  maxSpeed: 40,
  steerForce: 26,
});

export const GAME = Object.freeze({
  duration: 90,
  balls: 3,
  comboWindow: 2.6,
  maxMultiplier: 12,
  launchZ: 10.5,
  launchHeight: 2.1,
  respawnDelay: 1.05,
  ballSaveDuration: 5,
});

export const ACTION_LEFT_STEER = 1;
export const ACTION_RIGHT_STEER = 2;
export const ACTION_LEFT_FLIP = 4;
export const ACTION_RIGHT_FLIP = 8;

const FLIPPER_LENGTH = 3.1;
const FLIPPER_THICKNESS = 0.34;

export function hashString(input) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRng(seedStr) {
  return mulberry32(hashString(String(seedStr)));
}

function damp(x, y, lambda, dt) {
  return x + (y - x) * (1 - Math.exp(-lambda * dt));
}

function buildPads() {
  const defs = [
    { x: -6.6, z: 6.4, dx: 0.28, dz: -1 },
    { x: 6.6, z: 3.4, dx: -0.32, dz: -1 },
    { x: 0, z: 9.0, dx: 0, dz: -1 },
  ];
  return defs.map((d) => {
    const len = Math.hypot(d.dx, d.dz);
    return {
      x: d.x,
      y: 0.03,
      z: d.z,
      dirX: d.dx / len,
      dirZ: d.dz / len,
      radius: 1.45,
      cooldown: 0,
    };
  });
}

function buildGuides() {
  const defs = [
    { ax: -TABLE.halfWidth, az: 9.0, bx: -6.2, bz: 12.8 },
    { ax: TABLE.halfWidth, az: 9.0, bx: 6.2, bz: 12.8 },
  ];
  return defs.map((d) => {
    const cx = (d.ax + d.bx) / 2;
    const cz = (d.az + d.bz) / 2;
    const ilen = Math.hypot(-cx, -cz);
    return {
      ax: d.ax,
      az: d.az,
      bx: d.bx,
      bz: d.bz,
      radius: 0.3,
      insideX: -cx / ilen,
      insideZ: -cz / ilen,
    };
  });
}

function isNearPad(pads, x, z, radius) {
  const r2 = radius * radius;
  for (let i = 0; i < pads.length; i++) {
    const dx = x - pads[i].x;
    const dz = z - pads[i].z;
    if (dx * dx + dz * dz < r2) return true;
  }
  return false;
}

export function generateCity(seed, pads) {
  const rng = makeRng(String(seed));
  const blocks = [];
  const grid = new Map();

  for (let row = 0; row < TABLE.rows; row++) {
    for (let col = 0; col < TABLE.columns; col++) {
      const baseX = TABLE.cityXStart + col * TABLE.cell;
      const baseZ = TABLE.cityZStart + row * TABLE.cell;

      if (baseZ > 10.4) continue;
      if (Math.abs(baseX) < 1.8 && baseZ < -13.2) continue;
      if (isNearPad(pads, baseX, baseZ, 2.25)) continue;
      if (rng() > 0.72) continue;

      const x = baseX + (rng() - 0.5) * 0.14;
      const z = baseZ + (rng() - 0.5) * 0.14;

      const roll = rng();
      const kind = roll < 0.09 ? 'bumper' : roll < 0.36 ? 'solid' : 'fragile';

      let height;
      if (kind === 'bumper') {
        height = 1.0 + rng() * 1.1;
      } else if (kind === 'solid') {
        height = 0.9 + rng() * 1.9;
      } else if (rng() < 0.07) {
        height = 5.2 + rng() * 2.2;
      } else {
        height = 1.2 + rng() * 2.8;
      }

      const footprint = 1.34 + rng() * 0.26;
      // Match exact upstream city.ts RNG draws for palette + offsetHSL
      rng(); // palette index
      rng(); // h offset
      rng(); // s offset
      rng(); // l offset

      const health = kind === 'fragile' ? 1 : kind === 'solid' ? 3 : 2;
      const half = footprint / 2;
      const block = {
        id: blocks.length,
        kind,
        minX: x - half,
        minY: 0,
        minZ: z - half,
        maxX: x + half,
        maxY: height,
        maxZ: z + half,
        cx: x,
        cy: height / 2,
        cz: z,
        health,
        maxHealth: health,
        active: true,
        gx: col,
        gz: row,
        bumperCooldown: 0,
      };

      if (kind === 'bumper') {
        rng(); // capColor palette index
      }

      blocks.push(block);
      const key = `${col},${row}`;
      const list = grid.get(key);
      if (list) list.push(block);
      else grid.set(key, [block]);
    }
  }
  return { blocks, grid };
}

function makeFlipper(side, pivotX, pivotZ) {
  const restAngle = side === 'left' ? -0.36 : 0.36;
  const activeAngle = side === 'left' ? 0.46 : -0.46;
  return {
    side,
    pivotX,
    pivotY: 0.35,
    pivotZ,
    restAngle,
    activeAngle,
    angle: restAngle,
    prevAngle: restAngle,
    activeTimer: 0,
    hitCooldown: 0,
    angularSpeed: 0,
  };
}

function fireFlipper(f) {
  f.activeTimer = 0.16;
  f.hitCooldown = 0;
}

function updateFlipper(f, dt) {
  f.prevAngle = f.angle;
  f.activeTimer = Math.max(0, f.activeTimer - dt);
  const target = f.activeTimer > 0 ? f.activeAngle : f.restAngle;
  f.angle = damp(f.angle, target, 28, dt);
  f.angularSpeed = (f.angle - f.prevAngle) / Math.max(dt, 0.0001);
  f.hitCooldown = Math.max(0, f.hitCooldown - dt);
}

function collideFlipper(f, ball) {
  if (ball.y > 1.45) return false;
  const dir = f.side === 'left' ? 1 : -1;
  const cos = Math.cos(f.angle);
  const sin = Math.sin(f.angle);

  const tipX = f.pivotX + dir * cos * FLIPPER_LENGTH;
  const tipZ = f.pivotZ - dir * sin * FLIPPER_LENGTH;

  const segX = tipX - f.pivotX;
  const segZ = tipZ - f.pivotZ;
  const lenSq = segX * segX + segZ * segZ;
  if (lenSq < 1e-6) return false;

  const t = Math.max(0, Math.min(1, ((ball.x - f.pivotX) * segX + (ball.z - f.pivotZ) * segZ) / lenSq));
  const closestX = f.pivotX + segX * t;
  const closestZ = f.pivotZ + segZ * t;

  const dx = ball.x - closestX;
  const dz = ball.z - closestZ;
  const distSq = dx * dx + dz * dz;
  const cr = BALL.radius + FLIPPER_THICKNESS;
  if (distSq >= cr * cr) return false;

  let nx = 0;
  let nz = -1;
  const dist = Math.sqrt(distSq);
  if (distSq > 1e-8) {
    nx = dx / dist;
    nz = dz / dist;
  }

  const pen = cr - dist;
  ball.x += nx * pen;
  ball.z += nz * pen;

  if (f.hitCooldown > 0) return false;

  // Faithful to upstream flippers.ts line 139
  const boost = Math.max(0, Math.min(18, f.angularSpeed * 0.65));
  ball.vx += nx * 6 + dir * 2.2;
  ball.vz += nz * 6 - 9 - boost;
  ball.vy = Math.max(ball.vy, 4.2 + boost * 0.3);

  f.hitCooldown = 0.12;
  return true;
}

function resolveSphereAABB(px, py, pz, r, b, out) {
  const cx = Math.max(b.minX, Math.min(px, b.maxX));
  const cy = Math.max(b.minY, Math.min(py, b.maxY));
  const cz = Math.max(b.minZ, Math.min(pz, b.maxZ));

  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 > r * r) return false;

  if (d2 > 1e-8) {
    const d = Math.sqrt(d2);
    out.nx = dx / d;
    out.ny = dy / d;
    out.nz = dz / d;
    out.depth = r - d;
    return true;
  }

  const dxMin = px - b.minX;
  const dxMax = b.maxX - px;
  const dyMin = py - b.minY;
  const dyMax = b.maxY - py;
  const dzMin = pz - b.minZ;
  const dzMax = b.maxZ - pz;
  const nearest = Math.min(dxMin, dxMax, dyMin, dyMax, dzMin, dzMax);

  if (nearest === dxMin) { out.nx = -1; out.ny = 0; out.nz = 0; out.depth = r + dxMin; }
  else if (nearest === dxMax) { out.nx = 1; out.ny = 0; out.nz = 0; out.depth = r + dxMax; }
  else if (nearest === dyMin) { out.nx = 0; out.ny = -1; out.nz = 0; out.depth = r + dyMin; }
  else if (nearest === dyMax) { out.nx = 0; out.ny = 1; out.nz = 0; out.depth = r + dyMax; }
  else if (nearest === dzMin) { out.nx = 0; out.ny = 0; out.nz = -1; out.depth = r + dzMin; }
  else { out.nx = 0; out.ny = 0; out.nz = 1; out.depth = r + dzMax; }
  return true;
}

function collideGuide(ball, g) {
  const abx = g.bx - g.ax;
  const abz = g.bz - g.az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) return 0;
  const t = Math.max(0, Math.min(1, ((ball.x - g.ax) * abx + (ball.z - g.az) * abz) / lenSq));
  const cx = g.ax + abx * t;
  const cz = g.az + abz * t;
  const dx = ball.x - cx;
  const dz = ball.z - cz;
  const d2 = dx * dx + dz * dz;
  const r = g.radius + BALL.radius;
  if (d2 >= r * r) return 0;

  const d = Math.sqrt(d2);
  let nx = 0;
  let nz = -1;
  if (d > 1e-6) {
    nx = dx / d;
    nz = dz / d;
  }
  if (nx * g.insideX + nz * g.insideZ < 0) {
    nx = -nx;
    nz = -nz;
  }
  ball.x += nx * (r - d);
  ball.z += nz * (r - d);

  const nv = ball.vx * nx + ball.vz * nz;
  if (nv >= 0) return 0;
  ball.vx -= nx * nv * 1.55;
  ball.vz -= nz * nv * 1.55;
  return -nv;
}

export class KaijuPinballSim {
  constructor(seed) {
    this.seed = seed;
    this.gameRng = makeRng(`${seed}:gameplay`);
    this.pads = buildPads();
    this.guides = buildGuides();
    const { blocks, grid } = generateCity(seed, this.pads);
    this.blocks = blocks;
    this.totalBlocks = blocks.length;
    this.totalBumpers = blocks.filter((b) => b.kind === 'bumper').length;
    this.grid = grid;

    this.leftFlipper = makeFlipper('left', -3.3, 13.2);
    this.rightFlipper = makeFlipper('right', 3.3, 13.2);

    this.ball = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, active: false };
    this.colOut = { nx: 0, ny: 0, nz: 0, depth: 0 };

    this.state = 'playing';
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.multiplier = 1;
    this.bestMultiplier = 1;
    this.blocksDestroyed = 0;
    this.bumperHits = 0;
    this.padHits = 0;
    this.flipperHits = 0;
    this.ballsSaved = 0;
    this.ballsLost = 0;
    this.ballsLeft = GAME.balls;
    this.timeLeft = GAME.duration;
    this.respawnTimer = 0;
    this.ballSaveTimer = 0;
    this.ballSaveAvailable = true;
    this.nextLaunchSave = true;
    this.chainQueue = [];
    this.chainWindow = 0;
    this.chainCount = 0;
    this.bestChain = 0;
    this.ticks = 0;

    this.launchBall(true);
  }

  forEachNear(x, z, radius, cb) {
    const cell = TABLE.cell;
    const minGx = Math.floor((x - radius - TABLE.cityXStart) / cell);
    const maxGx = Math.floor((x + radius - TABLE.cityXStart) / cell);
    const minGz = Math.floor((z - radius - TABLE.cityZStart) / cell);
    const maxGz = Math.floor((z + radius - TABLE.cityZStart) / cell);
    for (let gx = minGx; gx <= maxGx; gx++) {
      for (let gz = minGz; gz <= maxGz; gz++) {
        const list = this.grid.get(`${gx},${gz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const b = list[i];
          if (b.active) cb(b);
        }
      }
    }
  }

  launchBall(allowSave = true) {
    this.ballSaveAvailable = allowSave;
    this.ballSaveTimer = allowSave ? GAME.ballSaveDuration : 0;
    const startX = (this.gameRng() - 0.5) * 0.6;
    const startVx = (this.gameRng() - 0.5) * 1.4;
    this.ball.x = startX;
    this.ball.y = GAME.launchHeight;
    this.ball.z = TABLE.topZ + 1.8;
    this.ball.vx = startVx;
    this.ball.vy = -2.5;
    this.ball.vz = GAME.launchZ;
    this.ball.active = true;
  }

  resetCombo() {
    this.combo = 0;
    this.comboTimer = 0;
    this.multiplier = 1;
  }

  registerCombo() {
    this.combo += 1;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.comboTimer = GAME.comboWindow;
    this.multiplier = Math.min(GAME.maxMultiplier, 1 + this.combo * 0.25);
    if (this.multiplier > this.bestMultiplier) this.bestMultiplier = this.multiplier;
  }

  addScore(base) {
    const pts = Math.max(1, Math.round(base * this.multiplier));
    this.score += pts;
    return pts;
  }

  damageBlock(block, amount) {
    if (!block.active) return false;
    block.health -= amount;
    if (block.health <= 0) {
      block.active = false;
      block.health = 0;
      return true;
    }
    return false;
  }

  scheduleChain(source, depth) {
    if (depth >= 2) return;
    const targets = new Set();
    this.forEachNear(source.cx, source.cz, 3.0, (b) => {
      if (b !== source && b.active) targets.add(b);
    });
    let added = 0;
    for (const block of targets) {
      if (this.chainQueue.length >= 60 || added >= 8) break;
      this.chainQueue.push({
        block,
        delay: 0.04 + this.gameRng() * 0.1,
        amount: 1.05,
        depth: depth + 1,
      });
      added += 1;
    }
  }

  processChain(dt) {
    this.chainWindow = Math.max(0, this.chainWindow - dt);
    if (this.chainWindow <= 0) this.chainCount = 0;

    for (let i = this.chainQueue.length - 1; i >= 0; i--) {
      const item = this.chainQueue[i];
      item.delay -= dt;
      if (item.delay > 0) continue;
      this.chainQueue.splice(i, 1);

      if (!item.block.active) continue;
      const destroyed = this.damageBlock(item.block, item.amount);
      if (!destroyed) continue;

      this.blocksDestroyed += 1;
      this.chainCount += 1;
      if (this.chainCount > this.bestChain) this.bestChain = this.chainCount;
      this.chainWindow = 0.8;
      this.addScore(70 + this.chainCount * 25);
      this.scheduleChain(item.block, item.depth);
    }
  }

  drain() {
    if (this.state !== 'playing' || !this.ball.active) return;
    const saved = this.ballSaveAvailable && this.ballSaveTimer > 0;
    this.ball.active = false;
    this.resetCombo();
    this.chainQueue.length = 0;
    this.chainCount = 0;

    if (saved) {
      this.ballsSaved += 1;
      this.ballSaveAvailable = false;
      this.ballSaveTimer = 0;
      this.nextLaunchSave = false;
      this.respawnTimer = 0.8;
      return;
    }

    this.ballsLost += 1;
    this.ballsLeft -= 1;
    this.nextLaunchSave = true;
    if (this.ballsLeft <= 0) {
      this.state = 'ended';
    } else {
      this.respawnTimer = GAME.respawnDelay;
    }
  }

  collideWithBlock(block) {
    const ball = this.ball;
    const out = this.colOut;
    if (!resolveSphereAABB(ball.x, ball.y, ball.z, BALL.radius, block, out)) return;

    ball.x += out.nx * (out.depth + 0.001);
    ball.y += out.ny * (out.depth + 0.001);
    ball.z += out.nz * (out.depth + 0.001);

    const nv = ball.vx * out.nx + ball.vy * out.ny + ball.vz * out.nz;
    if (nv >= 0) return;

    const impactSpeed = -nv;
    const restitution = block.kind === 'bumper' ? 0.92 : 0.48;
    const factor = -(1 + restitution) * nv;
    ball.vx += out.nx * factor;
    ball.vy += out.ny * factor;
    ball.vz += out.nz * factor;
    ball.vx += (this.gameRng() - 0.5) * 0.6;
    ball.vz += (this.gameRng() - 0.5) * 0.6;

    if (block.kind === 'bumper' && block.bumperCooldown <= 0) {
      block.bumperCooldown = 0.2;
      this.bumperHits += 1;
      ball.vx += out.nx * 7;
      ball.vy += out.ny * 7 + 2.2;
      ball.vz += out.nz * 7 - 4.5;
      this.addScore(250);
    }

    if (impactSpeed <= 2) return;

    const damage = Math.max(0.35, (impactSpeed - 1) * 0.38);
    const destroyed = this.damageBlock(block, damage);
    this.registerCombo();

    if (destroyed) {
      this.blocksDestroyed += 1;
      this.addScore(120);
      this.scheduleChain(block, 0);
    } else {
      this.addScore(20);
    }
  }

  step(mask) {
    if (this.state !== 'playing') return false;
    const dt = FIXED_STEP;
    this.ticks += 1;

    if (this.respawnTimer > 0) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        if (this.ballsLeft > 0) this.launchBall(this.nextLaunchSave);
        else this.state = 'ended';
      }
      return this.state === 'playing';
    }

    this.ballSaveTimer = Math.max(0, this.ballSaveTimer - dt);
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.state = 'ended';
      return false;
    }

    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer <= 0) this.resetCombo();
    }

    if (mask & ACTION_LEFT_FLIP) fireFlipper(this.leftFlipper);
    if (mask & ACTION_RIGHT_FLIP) fireFlipper(this.rightFlipper);

    updateFlipper(this.leftFlipper, dt);
    updateFlipper(this.rightFlipper, dt);

    const ball = this.ball;
    if (ball.active) {
      ball.vy += BALL.gravityY * dt;
      ball.vz += BALL.gravityZ * dt;

      let steer = 0;
      if (mask & ACTION_LEFT_STEER) steer -= 1;
      if (mask & ACTION_RIGHT_STEER) steer += 1;
      if (steer !== 0) {
        ball.vx += steer * BALL.steerForce * dt;
      }

      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.z += ball.vz * dt;

      if (ball.y < BALL.radius) {
        ball.y = BALL.radius;
        if (ball.vy < 0) {
          const bounce = -ball.vy * BALL.restitution;
          ball.vy = bounce > 1.2 ? bounce : 0;
        }
        ball.vx *= 0.9988;
        ball.vz *= 0.9988;
      }

      const limitX = TABLE.halfWidth - BALL.radius;
      if (ball.x < -limitX) {
        ball.x = -limitX;
        if (ball.vx < 0) ball.vx = -ball.vx * BALL.wallRestitution;
      } else if (ball.x > limitX) {
        ball.x = limitX;
        if (ball.vx > 0) ball.vx = -ball.vx * BALL.wallRestitution;
      }

      const topLimit = TABLE.topZ + BALL.radius;
      if (ball.z < topLimit) {
        ball.z = topLimit;
        if (ball.vz < 0) ball.vz = -ball.vz * BALL.wallRestitution;
      }

      if (ball.z > TABLE.drainZ || ball.y < -2) {
        this.drain();
      } else {
        this.forEachNear(ball.x, ball.z, BALL.radius + 0.25, (block) => {
          this.collideWithBlock(block);
        });

        for (let i = 0; i < this.guides.length; i++) {
          collideGuide(ball, this.guides[i]);
        }

        if (collideFlipper(this.leftFlipper, ball)) this.flipperHits += 1;
        else if (collideFlipper(this.rightFlipper, ball)) this.flipperHits += 1;

        for (let i = 0; i < this.pads.length; i++) {
          const pad = this.pads[i];
          if (pad.cooldown > 0) continue;
          if (ball.y > 1.25) continue;
          const dx = ball.x - pad.x;
          const dz = ball.z - pad.z;
          if (dx * dx + dz * dz > pad.radius * pad.radius) continue;
          pad.cooldown = 0.8;
          ball.vx += pad.dirX * 16;
          ball.vz += pad.dirZ * 16;
          ball.vy = Math.max(ball.vy, 5.5);
          this.padHits += 1;
          this.addScore(50);
        }

        const speed = Math.hypot(ball.vx, ball.vy, ball.vz);
        if (speed > BALL.maxSpeed) {
          const s = BALL.maxSpeed / speed;
          ball.vx *= s;
          ball.vy *= s;
          ball.vz *= s;
        }
      }
    }

    if (this.state === 'playing') {
      this.processChain(dt);
    }

    for (let i = 0; i < this.blocks.length; i++) {
      const b = this.blocks[i];
      if (b.active && b.bumperCooldown > 0) {
        b.bumperCooldown = Math.max(0, b.bumperCooldown - dt);
      }
    }
    for (let i = 0; i < this.pads.length; i++) {
      if (this.pads[i].cooldown > 0) {
        this.pads[i].cooldown = Math.max(0, this.pads[i].cooldown - dt);
      }
    }

    return this.state === 'playing';
  }

  getSummary() {
    return {
      score: this.score,
      ticks: this.ticks,
      time_s: Number((this.ticks / TICK_RATE_HZ).toFixed(4)),
      time_left_s: Number(this.timeLeft.toFixed(4)),
      blocks_destroyed: this.blocksDestroyed,
      total_blocks: this.totalBlocks,
      total_bumpers: this.totalBumpers,
      bumper_hits: this.bumperHits,
      pad_hits: this.padHits,
      flipper_hits: this.flipperHits,
      max_combo: this.maxCombo,
      best_multiplier: this.bestMultiplier,
      best_chain: this.bestChain,
      balls_saved: this.ballsSaved,
      balls_lost: this.ballsLost,
      balls_left: this.ballsLeft,
      state: this.state,
      final_ball_pos: [
        Number(this.ball.x.toFixed(4)),
        Number(this.ball.y.toFixed(4)),
        Number(this.ball.z.toFixed(4)),
      ],
    };
  }
}

export function sha256Hex(str) {
  return 'sha256:' + createHash('sha256').update(str).digest('hex');
}

export function replayActions(seed, actions) {
  const sim = new KaijuPinballSim(seed);
  for (let i = 0; i < actions.length; i++) {
    if (!sim.step(actions[i])) break;
  }
  const summary = sim.getSummary();
  const actionsSha = sha256Hex(JSON.stringify(actions));
  const payload = JSON.stringify({
    game_id: GAME_ID,
    commit_sha: UPSTREAM_COMMIT,
    seed,
    actions_sha256: actionsSha,
    summary,
  });
  return {
    summary,
    determinism_hash: sha256Hex(payload),
    actions_sha256: actionsSha,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args[0] === '--verify' && args[1]) {
    const data = JSON.parse(readFileSync(args[1], 'utf8'));
    const r1 = replayActions(data.rng_seed, data.actions);
    const r2 = replayActions(data.rng_seed, data.actions);
    const ok =
      r1.determinism_hash === r2.determinism_hash &&
      r1.determinism_hash === data.determinism_hash &&
      r1.summary.score === data.final_score;
    console.log(JSON.stringify({
      file: args[1],
      ok,
      score: r1.summary.score,
      expected_score: data.final_score,
      hash_match: r1.determinism_hash === data.determinism_hash,
      double_run_match: r1.determinism_hash === r2.determinism_hash,
      determinism_hash: r1.determinism_hash,
    }));
    process.exit(ok ? 0 : 1);
  }
}
