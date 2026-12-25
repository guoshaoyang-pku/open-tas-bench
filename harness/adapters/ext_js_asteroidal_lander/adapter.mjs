/**
 * Headless deterministic TRUE-TAS adapter for benburrill/asteroidal-lander
 * Upstream SHA: 27b6a87d55e0201db4649b3fcf32346eeee2ca99 (MIT)
 *
 * Drives upstream src/engine/vmath.js, src/engine/collision.js,
 * src/shape.js, src/utils.js, src/ship.js, and static/city-ship.json directly
 * at fixed dt = 1000/60 ms (60 Hz).
 *
 * Zero external npm dependencies: uses a self-contained deterministic seeded
 * 2D gradient noise inside the exact Asteroid terrain formula (defaultOctaves,
 * coolSpots, flattening, grav=300, radius=5000, nsides=200) from src/asteroid.js.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";

export const UPSTREAM_REPO = "benburrill/asteroidal-lander";
export const UPSTREAM_SHA = "27b6a87d55e0201db4649b3fcf32346eeee2ca99";
export const TICK_RATE_HZ = 60;
export const DT_MS = 1000 / TICK_RATE_HZ;
export const DEFAULT_SRC_DIR = process.env.AL_SRC || "/tmp/open-tas-ext-batch24/asteroidal-lander";

// Action alphabet (single token per tick)
export const ACTION_CODES = ["N", "U", "L", "R", "D", "UL", "UR", "UD"];

export function decodeAction(code) {
  return {
    thrustForward: code === "U" || code === "UL" || code === "UR" || code === "UD",
    turnLeft: code === "L" || code === "UL",
    turnRight: code === "R" || code === "UR",
    dampRot: code === "D" || code === "UD",
  };
}

// Install minimal headless window shim + deterministic Math.random guard
// (upstream Ship.update sets window.fuel and calls _randExhaust for visual flames only).
const origRandom = Math.random;
let _rngState = 0x12345678;
export function installDeterministicShims(seed = 42) {
  _rngState = (seed >>> 0) || 0x12345678;
  if (typeof globalThis.window === "undefined") {
    globalThis.window = { fuel: 1 };
  }
  Math.random = () => {
    _rngState = (_rngState + 0x6d2b79f5) | 0;
    let t = Math.imul(_rngState ^ (_rngState >>> 15), 1 | _rngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function restoreShims() {
  Math.random = origRandom;
}

// Seeded 2D smooth value noise in [-1, 1] matching OpenSimplexNoise.noise2D range
function makeSeededNoise2D(seed) {
  const s = (seed >>> 0) || 1;
  function hash2(ix, iy) {
    let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(s, 1442695041);
    h = (h ^ (h >>> 13)) | 0;
    h = Math.imul(h, 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
  }
  function fade(t) {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }
  return function noise2D(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fade(fx);
    const v = fade(fy);
    const a = hash2(ix, iy);
    const b = hash2(ix + 1, iy);
    const c = hash2(ix, iy + 1);
    const d = hash2(ix + 1, iy + 1);
    const x1 = a + (b - a) * u;
    const x2 = c + (d - c) * u;
    return x1 + (x2 - x1) * v;
  };
}

// Exact multiOctave & coolSpots from src/asteroid.js
const DEFAULT_OCTAVES = [
  { freq: 1.5, mag: 1 / 3, pow: 1 },
  { freq: 3, mag: 1 / 4, pow: 1 },
  { freq: 6, mag: 1 / 2, pow: 5 },
  { freq: 12, mag: 1 / 32, pow: 1 },
];

function multiOctave(gen, octaves) {
  return function (...args) {
    return octaves.reduce(
      (sum, oct) => sum + oct.mag * Math.pow(gen(...args.map((a) => a * oct.freq)), oct.pow),
      0
    );
  };
}

function coolSpots(radii, sectors, opts = {}) {
  const fthresh = opts.fthresh || 10;
  const cool = [];
  let i = 1;
  for (let sector = 0; sector < sectors; sector++) {
    const end = Math.floor(((sector + 1) / sectors) * radii.length);
    let maxIndex = -1;
    let maxScore = -Infinity;
    for (; i < end; i++) {
      const p = radii[i - 1];
      const s = radii[i];
      const e = radii[(i + 1) % radii.length];
      const n = radii[(i + 2) % radii.length];
      const crookedness = Math.max(Math.abs(e - s) - fthresh, 0);
      const leftDescent = Math.max(p - s, 0);
      const rightDescent = Math.max(n - e, 0);
      const score = leftDescent + rightDescent - crookedness / 2;
      if (score > maxScore) {
        maxScore = score;
        maxIndex = i;
      }
    }
    if (maxIndex !== -1) {
      cool.push(maxIndex);
      if (maxIndex === end - 1) i++;
    }
  }
  return cool;
}

export async function loadUpstream(srcDir = DEFAULT_SRC_DIR) {
  const vmath = await import(pathToFileURL(path.join(srcDir, "src/engine/vmath.js")).href);
  const collision = await import(pathToFileURL(path.join(srcDir, "src/engine/collision.js")).href);
  const shape = await import(pathToFileURL(path.join(srcDir, "src/shape.js")).href);
  const utils = await import(pathToFileURL(path.join(srcDir, "src/utils.js")).href);
  const shipMod = await import(pathToFileURL(path.join(srcDir, "src/ship.js")).href);
  const cityShipData = JSON.parse(
    fs.readFileSync(path.join(srcDir, "static/city-ship.json"), "utf8")
  );
  return { ...vmath, ...collision, ...shape, ...utils, ...shipMod, cityShipData };
}

export class HeadlessAsteroid {
  constructor(up, radius, nsides, seed) {
    this.Vec2 = up.Vec2;
    nsides = Math.max(3, nsides);
    this.centralAngle = (2 * Math.PI) / nsides;
    const noise2D = makeSeededNoise2D(seed);
    const nfunc = multiOctave(noise2D, DEFAULT_OCTAVES);

    const radii = new Array(nsides);
    const units = new Array(nsides);
    for (let i = 0; i < nsides; i++) {
      const ux = Math.cos(i * this.centralAngle);
      const uy = Math.sin(i * this.centralAngle);
      radii[i] = radius * (1 + nfunc(ux, uy) / 2);
      units[i] = new up.Vec2(ux, uy);
    }

    this.cool = coolSpots(radii, 10);
    for (const idx of this.cool) {
      const ni = (idx + 1) % radii.length;
      radii[idx] = radii[ni] = (radii[idx] + radii[ni]) / 2;
    }

    const extreme = up.mapMinMax(radii);
    this.minRadius = extreme.min;
    this.maxRadius = extreme.max;
    units.forEach((u, i) => u.imul(radii[i]));
    this.shape = new up.Polygon(units);
    this.length = nsides;
    this.pos = new up.Vec2(0, 0);
    this.grav = 300;
  }

  getSlice(obj) {
    const dist = obj.pos.sub(this.pos).mag();
    const angle = this.angleFor(obj.pos);
    const angularRadius = Math.atan(obj.shape.radius / dist);
    return [
      this.indexForAngle(angle - angularRadius),
      this.indexForAngle(angle + angularRadius),
    ];
  }

  angleFor(pos) {
    return Math.atan2(pos.y - this.pos.y, pos.x - this.pos.x);
  }

  indexForAngle(angle) {
    return Math.floor(angle / this.centralAngle);
  }

  normalizeIndex(idx) {
    idx %= this.length;
    return idx < 0 ? this.length + idx : idx;
  }

  getPoint(idx) {
    return this.shape.points[this.normalizeIndex(idx)];
  }

  isCool(idx) {
    idx = this.normalizeIndex(idx);
    let lo = 0;
    let hi = this.cool.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (this.cool[mid] < idx) lo = mid + 1;
      else if (this.cool[mid] > idx) hi = mid - 1;
      else return true;
    }
    return false;
  }

  getCoolPadInfo(idx) {
    const p1 = this.getPoint(idx);
    const p2 = this.getPoint(idx + 1);
    const mid = p1.add(p2).div(2);
    const norm = p1.sub(p2).perp().unit();
    // Ensure norm points outward from origin
    const outNorm = norm.dot(mid) >= 0 ? norm : norm.mul(-1);
    const len = p2.sub(p1).mag();
    return { idx, p1, p2, mid, norm: outNorm, len, angle: Math.atan2(mid.y, mid.x) };
  }
}

export class AsteroidalLanderEnv {
  constructor(up, opt = {}) {
    this.up = up;
    this.seed = opt.seed ?? 42;
    this.maxTicks = opt.maxTicks ?? 4000;
    this.dt = opt.dt ?? DT_MS;
    this.initTheta = opt.initTheta ?? ((this.seed * 0.6180339887498949) % 1) * 2 * Math.PI;
    this.reset();
  }

  reset() {
    installDeterministicShims(this.seed);
    this.asteroid = new HeadlessAsteroid(this.up, 5000, 200, this.seed);
    const rShip = this.asteroid.maxRadius + 400;
    this.initialRShip = rShip;
    this.initialVOrb = Math.sqrt(this.asteroid.grav / rShip);
    this.ship = new this.up.Ship(this.up.cityShipData, {
      pos: new this.up.Vec2(0, -rShip),
      vel: new this.up.Vec2(this.initialVOrb, 0),
      theta: this.initTheta,
      crest: 0.3,
      sfric: 0.9,
      dfric: 0.7,
      fuel: 1.5,
    });
    this.ticks = 0;
    this.done = false;
    this.outcome = "running";
    this.landed = false;
    this.crashed = false;
    this.damage = 0;
    this.lastImpactDeltaV = 0;
    this.maxImpactDeltaV = 0;
    this.contactTicks = 0;
    this.stableTicks = 0;
    this.landedCool = false;
    this.landedPadIdx = -1;
    this.finalAlignDot = 0;
    this.finalSpeed = 0;
    this.finalOmega = 0;
    return this.getState();
  }

  getState() {
    return {
      tick: this.ticks,
      x: this.ship.pos.x,
      y: this.ship.pos.y,
      vx: this.ship.vel.x,
      vy: this.ship.vel.y,
      theta: this.ship.theta,
      omega: this.ship.omega,
      throttle: this.ship.throttle,
      fuel: this.ship.fuel,
      alt: this.ship.getAltitude(this.asteroid),
      done: this.done,
      outcome: this.outcome,
    };
  }

  step(actionCode) {
    if (this.done) return this.getState();
    const dt = this.dt;
    const act = typeof actionCode === "string" ? decodeAction(actionCode) : actionCode;

    // Exact AsteroidalLander.update sequence
    this.ship.gravitate(this.asteroid, dt);
    this.ship.update(dt, {
      turnLeft: act.turnLeft || (act.dampRot && this.ship.omega >= this.ship.thrustTorque * dt),
      turnRight: act.turnRight || (act.dampRot && this.ship.omega <= -this.ship.thrustTorque * dt),
      thrustForward: act.thrustForward,
    });

    const normals = [];
    const origVel = this.ship.vel.copy();
    let vulnerable = false;
    let cool = true;
    let touchedPad = -1;

    const [lo, hi] = this.asteroid.getSlice(this.ship);
    for (let i = lo; i <= hi; i++) {
      const p1 = this.asteroid.getPoint(i);
      const p2 = this.asteroid.getPoint(i + 1);
      const collision = this.up.rtripolycol(
        this.asteroid.pos,
        p1,
        p2,
        this.ship.getBounds()
      );
      if (collision) {
        normals.push(collision.norm);
        const vReg = this.ship.shape.region.vulnerable;
        const vPoints = vReg.trfPoints(this.ship.getTransform());
        if (this.up.rtripolycol(this.asteroid.pos, p1, p2, vPoints)) {
          vulnerable = true;
        }
        if (!this.asteroid.isCool(i)) cool = false;
        else touchedPad = this.asteroid.normalizeIndex(i);
        this.ship.collide(collision);
      }
    }

    this.ticks++;

    if (normals.length) {
      this.contactTicks++;
      const avgNorm = this.up.Vec2.average(normals).unit();
      const dSpeed = origVel.sub(this.ship.vel).mag();
      const speed = this.ship.vel.mag();
      this.lastImpactDeltaV = dSpeed;
      if (dSpeed > this.maxImpactDeltaV) this.maxImpactDeltaV = dSpeed;

      const forward = this.up.Vec2.fromPolar(1, this.ship.theta);
      const alignDot = forward.dot(avgNorm);
      this.finalAlignDot = alignDot;
      this.finalSpeed = speed;
      this.finalOmega = this.ship.omega;

      if (vulnerable || dSpeed > 0.05) {
        this.done = true;
        this.crashed = true;
        this.damage = vulnerable ? 100 : Math.min(100, Math.round((dSpeed / 0.05) * 100));
        this.outcome = vulnerable ? "crash_vulnerable" : "crash_hard_impact";
      } else {
        const stable = alignDot > 0.99 && speed < 0.0002 && Math.abs(this.ship.omega) < 6e-7;
        if (stable) this.stableTicks++;
        if (cool && stable) {
          this.done = true;
          this.landed = true;
          this.landedCool = true;
          this.landedPadIdx = touchedPad;
          this.damage = 0;
          this.outcome = "landed_cool_spot";
        }
      }
    }

    if (!this.done && this.ticks >= this.maxTicks) {
      this.done = true;
      this.outcome = "timeout";
    }

    // Escape check
    const r = this.ship.pos.mag();
    if (!this.done && r > this.asteroid.maxRadius * 4) {
      this.done = true;
      this.outcome = "escaped";
    }

    return this.getState();
  }

  replay(actions) {
    this.reset();
    const trace = [];
    for (let i = 0; i < actions.length; i++) {
      const s = this.step(actions[i]);
      trace.push([
        s.tick,
        +s.x.toFixed(6),
        +s.y.toFixed(6),
        +s.vx.toFixed(6),
        +s.vy.toFixed(6),
        +s.theta.toFixed(6),
        +s.omega.toFixed(6),
        +s.fuel.toFixed(8),
        s.done ? 1 : 0,
      ]);
      if (s.done) break;
    }
    const sha256 = crypto
      .createHash("sha256")
      .update(JSON.stringify({ seed: this.seed, outcome: this.outcome, trace }))
      .digest("hex");

    const remainingFuelPct = +(this.ship.fuel * 100).toFixed(4);
    const fuelUsedPct = +((1 - this.ship.fuel) * 100).toFixed(4);
    return {
      outcome: this.outcome,
      landed: this.landed,
      crashed: this.crashed,
      cool_spot: this.landedCool,
      pad_idx: this.landedPadIdx,
      damage: this.damage,
      ticks: this.ticks,
      time_elapsed_ms: +(this.ticks * this.dt).toFixed(2),
      remaining_fuel_pct: remainingFuelPct,
      fuel_used_pct: fuelUsedPct,
      impact_velocity: +this.maxImpactDeltaV.toFixed(8),
      final_speed: +this.finalSpeed.toFixed(8),
      final_omega: +this.finalOmega.toExponential(4),
      final_align_dot: +this.finalAlignDot.toFixed(6),
      final_pos: [+this.ship.pos.x.toFixed(4), +this.ship.pos.y.toFixed(4)],
      final_vel: [+this.ship.vel.x.toFixed(6), +this.ship.vel.y.toFixed(6)],
      final_theta: +this.ship.theta.toFixed(6),
      determinism_hash: `sha256:${sha256}`,
      trace_len: trace.length,
    };
  }
}

export function normalizeAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}
