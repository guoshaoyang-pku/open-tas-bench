// Deterministic headless simulation of dante01yoon/codex-3d-racing-game-new (MIT, commit 14ffe692)
// Zero DOM, zero Three.js dependencies. Exact physics constants and equations preserved.

import { createHash } from "node:crypto";

export const FIXED_HZ = 60;
export const FIXED_DT = 1 / FIXED_HZ;
export const TOTAL_LAPS_DEFAULT = 3;
export const RACE_DURATION = 180;
export const COLLISION_RADIUS = 2.6;

// --- Seeded PRNG (Mulberry32) ---
export function makeRng(seed) {
  let s = (Number(seed) >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function mapLinear(x, a1, a2, b1, b2) {
  return b1 + ((x - a1) * (b2 - b1)) / (a2 - a1);
}

function damp(x, y, lambda, dt) {
  return x + (y - x) * (1 - Math.exp(-lambda * dt));
}

// --- Minimal Three.js-equivalent Vec3 / Quat ---
export class Vec3 {
  constructor(x = 0, y = 0, z = 0) {
    this.x = x;
    this.y = y;
    this.z = z;
  }
  set(x, y, z) {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  }
  copy(v) {
    this.x = v.x;
    this.y = v.y;
    this.z = v.z;
    return this;
  }
  clone() {
    return new Vec3(this.x, this.y, this.z);
  }
  add(v) {
    this.x += v.x;
    this.y += v.y;
    this.z += v.z;
    return this;
  }
  addScaledVector(v, s) {
    this.x += v.x * s;
    this.y += v.y * s;
    this.z += v.z * s;
    return this;
  }
  sub(v) {
    this.x -= v.x;
    this.y -= v.y;
    this.z -= v.z;
    return this;
  }
  multiplyScalar(s) {
    this.x *= s;
    this.y *= s;
    this.z *= s;
    return this;
  }
  dot(v) {
    return this.x * v.x + this.y * v.y + this.z * v.z;
  }
  crossVectors(a, b) {
    const ax = a.x, ay = a.y, az = a.z;
    const bx = b.x, by = b.y, bz = b.z;
    this.x = ay * bz - az * by;
    this.y = az * bx - ax * bz;
    this.z = ax * by - ay * bx;
    return this;
  }
  cross(v) {
    return this.crossVectors(this, v);
  }
  lengthSq() {
    return this.x * this.x + this.y * this.y + this.z * this.z;
  }
  length() {
    return Math.sqrt(this.lengthSq());
  }
  normalize() {
    const len = this.length();
    if (len === 0) return this.set(0, 0, 0);
    return this.multiplyScalar(1 / len);
  }
  distanceToSquared(v) {
    const dx = this.x - v.x;
    const dy = this.y - v.y;
    const dz = this.z - v.z;
    return dx * dx + dy * dy + dz * dz;
  }
  distanceTo(v) {
    return Math.sqrt(this.distanceToSquared(v));
  }
  applyQuaternion(q) {
    const x = this.x, y = this.y, z = this.z;
    const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
    const tx = 2 * (qy * z - qz * y);
    const ty = 2 * (qz * x - qx * z);
    const tz = 2 * (qx * y - qy * x);
    this.x = x + qw * tx + (qy * tz - qz * ty);
    this.y = y + qw * ty + (qz * tx - qx * tz);
    this.z = z + qw * tz + (qx * ty - qy * tx);
    return this;
  }
}

export class Quat {
  constructor(x = 0, y = 0, z = 0, w = 1) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
  }
  copy(q) {
    this.x = q.x;
    this.y = q.y;
    this.z = q.z;
    this.w = q.w;
    return this;
  }
  clone() {
    return new Quat(this.x, this.y, this.z, this.w);
  }
  normalize() {
    let l = Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z + this.w * this.w);
    if (l === 0) {
      this.x = 0; this.y = 0; this.z = 0; this.w = 1;
    } else {
      l = 1 / l;
      this.x *= l; this.y *= l; this.z *= l; this.w *= l;
    }
    return this;
  }
  setFromAxisAngle(axis, angle) {
    const halfAngle = angle / 2;
    const s = Math.sin(halfAngle);
    this.x = axis.x * s;
    this.y = axis.y * s;
    this.z = axis.z * s;
    this.w = Math.cos(halfAngle);
    return this;
  }
  setFromUnitVectors(vFrom, vTo) {
    let r = vFrom.dot(vTo) + 1;
    if (r < Number.EPSILON) {
      r = 0;
      if (Math.abs(vFrom.x) > Math.abs(vFrom.z)) {
        this.x = -vFrom.y; this.y = vFrom.x; this.z = 0; this.w = r;
      } else {
        this.x = 0; this.y = -vFrom.z; this.z = vFrom.y; this.w = r;
      }
    } else {
      this.x = vFrom.y * vTo.z - vFrom.z * vTo.y;
      this.y = vFrom.z * vTo.x - vFrom.x * vTo.z;
      this.z = vFrom.x * vTo.y - vFrom.y * vTo.x;
      this.w = r;
    }
    return this.normalize();
  }
  multiply(q) {
    const ax = this.x, ay = this.y, az = this.z, aw = this.w;
    const bx = q.x, by = q.y, bz = q.z, bw = q.w;
    this.x = ax * bw + aw * bx + ay * bz - az * by;
    this.y = ay * bw + aw * by + az * bx - ax * bz;
    this.z = az * bw + aw * bz + ax * by - ay * bx;
    this.w = aw * bw - ax * bx - ay * by - az * bz;
    return this;
  }
}

const Y_AXIS = new Vec3(0, 1, 0);
const UP = new Vec3(0, 1, 0);
const FORWARD_REF = new Vec3(0, 0, 1);

// --- Three.js-exact Centripetal CatmullRomCurve3 ---
function makeCubicPoly() {
  let c0 = 0, c1 = 0, c2 = 0, c3 = 0;
  function init(x0, x1, t0, t1) {
    c0 = x0;
    c1 = t0;
    c2 = -3 * x0 + 3 * x1 - 2 * t0 - t1;
    c3 = 2 * x0 - 2 * x1 + t0 + t1;
  }
  return {
    initNonuniformCatmullRom(x0, x1, x2, x3, dt0, dt1, dt2) {
      let t1 = (x1 - x0) / dt0 - (x2 - x0) / (dt0 + dt1) + (x2 - x1) / dt1;
      let t2 = (x2 - x1) / dt1 - (x3 - x1) / (dt1 + dt2) + (x3 - x2) / dt2;
      t1 *= dt1;
      t2 *= dt1;
      init(x1, x2, t1, t2);
    },
    calc(t) {
      const t2 = t * t;
      const t3 = t2 * t;
      return c0 + c1 * t + c2 * t2 + c3 * t3;
    },
  };
}

class CatmullRomCurve3 {
  constructor(points, closed = true, tension = 0.5) {
    this.points = points;
    this.closed = closed;
    this.tension = tension;
    this.arcLengthDivisions = 200;
    this._px = makeCubicPoly();
    this._py = makeCubicPoly();
    this._pz = makeCubicPoly();
    this._cacheArcLengths = null;
  }
  getPoint(t, target = new Vec3()) {
    const points = this.points;
    const l = points.length;
    const p = (l - (this.closed ? 0 : 1)) * t;
    let intPoint = Math.floor(p);
    let weight = p - intPoint;
    if (this.closed) {
      intPoint += intPoint > 0 ? 0 : (Math.floor(Math.abs(intPoint) / l) + 1) * l;
    } else if (weight === 0 && intPoint === l - 1) {
      intPoint = l - 2;
      weight = 1;
    }
    const p0 = points[(intPoint - 1) % l];
    const p1 = points[intPoint % l];
    const p2 = points[(intPoint + 1) % l];
    const p3 = points[(intPoint + 2) % l];

    let dt0 = Math.pow(p0.distanceToSquared(p1), 0.25);
    let dt1 = Math.pow(p1.distanceToSquared(p2), 0.25);
    let dt2 = Math.pow(p2.distanceToSquared(p3), 0.25);
    if (dt1 < 1e-4) dt1 = 1.0;
    if (dt0 < 1e-4) dt0 = dt1;
    if (dt2 < 1e-4) dt2 = dt1;

    this._px.initNonuniformCatmullRom(p0.x, p1.x, p2.x, p3.x, dt0, dt1, dt2);
    this._py.initNonuniformCatmullRom(p0.y, p1.y, p2.y, p3.y, dt0, dt1, dt2);
    this._pz.initNonuniformCatmullRom(p0.z, p1.z, p2.z, p3.z, dt0, dt1, dt2);

    return target.set(this._px.calc(weight), this._py.calc(weight), this._pz.calc(weight));
  }
  getLengths(divisions = this.arcLengthDivisions) {
    if (this._cacheArcLengths && this._cacheArcLengths.length === divisions + 1) {
      return this._cacheArcLengths;
    }
    const cache = [];
    let current = this.getPoint(0);
    let last = current;
    let sum = 0;
    cache.push(0);
    for (let p = 1; p <= divisions; p++) {
      current = this.getPoint(p / divisions);
      sum += current.distanceTo(last);
      cache.push(sum);
      last = current;
    }
    this._cacheArcLengths = cache;
    return cache;
  }
  getUtoTmapping(u) {
    const arcLengths = this.getLengths();
    const il = arcLengths.length;
    const targetArcLength = u * arcLengths[il - 1];
    let low = 0, high = il - 1, i = 0;
    while (low <= high) {
      i = Math.floor(low + (high - low) / 2);
      const comparison = arcLengths[i] - targetArcLength;
      if (comparison < 0) low = i + 1;
      else if (comparison > 0) high = i - 1;
      else {
        high = i;
        break;
      }
    }
    i = high;
    if (arcLengths[i] === targetArcLength) {
      return i / (il - 1);
    }
    const lengthBefore = arcLengths[i];
    const lengthAfter = arcLengths[i + 1];
    const segmentLength = lengthAfter - lengthBefore;
    const segmentFraction = (targetArcLength - lengthBefore) / segmentLength;
    return (i + segmentFraction) / (il - 1);
  }
  getPointAt(u, target = new Vec3()) {
    const t = this.getUtoTmapping(u);
    return this.getPoint(t, target);
  }
  getSpacedPoints(divisions = 5) {
    const points = [];
    for (let d = 0; d <= divisions; d++) {
      points.push(this.getPointAt(d / divisions));
    }
    return points;
  }
  getTangent(t, target = new Vec3()) {
    const delta = 0.0001;
    let t1 = t - delta;
    let t2 = t + delta;
    if (t1 < 0) t1 = 0;
    if (t2 > 1) t2 = 1;
    const pt1 = this.getPoint(t1);
    const pt2 = this.getPoint(t2);
    return target.copy(pt2).sub(pt1).normalize();
  }
  getTangentAt(u, target = new Vec3()) {
    const t = this.getUtoTmapping(u);
    return this.getTangent(t, target);
  }
}

// --- Upstream Map Definitions ---
export const MAPS = {
  "city-circuit": {
    id: "city-circuit",
    name: "Neon City Circuit",
    controlPoints: [
      { x: 0, y: 0, z: 220 },
      { x: 140, y: 0, z: 180 },
      { x: 240, y: 0, z: 40 },
      { x: 210, y: 0, z: -140 },
      { x: 60, y: 0, z: -240 },
      { x: -90, y: 0, z: -260 },
      { x: -230, y: 0, z: -170 },
      { x: -280, y: 0, z: -10 },
      { x: -210, y: 0, z: 160 },
      { x: -40, y: 0, z: 240 },
    ],
    halfWidth: 11,
    checkpointCount: 12,
    smoothing: 0.45,
    loop: true,
  },
  "desert-sprint": {
    id: "desert-sprint",
    name: "Dune Sprint",
    controlPoints: [
      { x: 0, y: 0, z: 260 },
      { x: 190, y: 0, z: 210 },
      { x: 260, y: 0, z: 60 },
      { x: 210, y: 0, z: -120 },
      { x: 60, y: 0, z: -260 },
      { x: -140, y: 0, z: -280 },
      { x: -260, y: 0, z: -120 },
      { x: -220, y: 0, z: 120 },
      { x: -60, y: 0, z: 260 },
    ],
    halfWidth: 10,
    checkpointCount: 10,
    smoothing: 0.5,
    loop: true,
  },
};

// --- Action Encoding ---
export const ACTION_CODES = ["N", "F", "FL", "FR", "B", "BL", "BR", "L", "R"];
export function decodeAction(code) {
  switch (code) {
    case "F":  return { forward: true,  backward: false, left: false, right: false };
    case "FL": return { forward: true,  backward: false, left: true,  right: false };
    case "FR": return { forward: true,  backward: false, left: false, right: true  };
    case "B":  return { forward: false, backward: true,  left: false, right: false };
    case "BL": return { forward: false, backward: true,  left: true,  right: false };
    case "BR": return { forward: false, backward: true,  left: false, right: true  };
    case "L":  return { forward: false, backward: false, left: true,  right: false };
    case "R":  return { forward: false, backward: false, left: false, right: true  };
    default:   return { forward: false, backward: false, left: false, right: false };
  }
}
export function encodeAction(inp) {
  if (inp.forward) return inp.left ? "FL" : inp.right ? "FR" : "F";
  if (inp.backward) return inp.left ? "BL" : inp.right ? "BR" : "B";
  return inp.left ? "L" : inp.right ? "R" : "N";
}

// --- Track ---
export class Track {
  constructor(config) {
    const curvePoints = config.controlPoints.map((p) => new Vec3(p.x, p.y ?? 0, p.z));
    this.halfWidth = config.halfWidth ?? 11;
    this.checkpointCount = config.checkpointCount ?? 12;
    this.path = new CatmullRomCurve3(curvePoints, config.loop ?? true, config.smoothing ?? 0.45);

    const segments = 480;
    const spacedPoints = this.path.getSpacedPoints(segments);
    if (spacedPoints.length > 0 && (config.loop ?? true)) {
      spacedPoints.pop();
    }
    this.centerline = spacedPoints.map((p) => p.clone());
    this.startPoint = this.centerline[0].clone();
    this.startDirection = this.path.getTangentAt(0).normalize();

    const pointCount = this.centerline.length;
    this.cumulativeLengths = new Array(pointCount).fill(0);
    this.segmentLengths = new Array(pointCount).fill(0);
    let acc = 0;
    for (let i = 0; i < pointCount; i++) {
      const len = this.centerline[i].distanceTo(this.centerline[(i + 1) % pointCount]);
      this.segmentLengths[i] = len;
      acc += len;
      this.cumulativeLengths[i] = acc;
    }
    this.totalLength = acc;

    this.checkpointDistances = [];
    for (let i = 0; i < this.checkpointCount; i++) {
      this.checkpointDistances.push((this.totalLength / this.checkpointCount) * i);
    }

    this._tv = new Vec3();
    this._tb = new Vec3();
  }
  getStartPosition() { return this.startPoint.clone(); }
  getStartDirection() { return this.startDirection.clone(); }
  getTotalLength() { return this.totalLength; }
  getHalfWidth() { return this.halfWidth; }
  getCheckpointCount() { return this.checkpointCount; }
  getPointAtDistance(distance, target = new Vec3()) {
    const wrapped = ((distance % this.totalLength) + this.totalLength) % this.totalLength;
    return this.path.getPointAt(wrapped / this.totalLength, target);
  }
  getDirectionAtDistance(distance, target = new Vec3()) {
    const wrapped = ((distance % this.totalLength) + this.totalLength) % this.totalLength;
    return this.path.getTangentAt(wrapped / this.totalLength, target).normalize();
  }
  isPointOnTrack(position) {
    let minSq = Infinity;
    const cl = this.centerline;
    for (let i = 0; i < cl.length; i++) {
      const d = position.distanceToSquared(cl[i]);
      if (d < minSq) minSq = d;
    }
    return Math.sqrt(minSq) <= this.halfWidth;
  }
  getProgress(position) {
    const cl = this.centerline;
    const pointCount = cl.length;
    let nearestIndex = 0;
    let nearestDistSq = Infinity;
    for (let i = 0; i < pointCount; i++) {
      const d = position.distanceToSquared(cl[i]);
      if (d < nearestDistSq) {
        nearestDistSq = d;
        nearestIndex = i;
      }
    }
    const nextIndex = (nearestIndex + 1) % pointCount;
    const sp = cl[nearestIndex];
    const ep = cl[nextIndex];
    this._tv.copy(ep).sub(sp);
    const segLen = this._tv.length();
    let projT = 0;
    if (segLen > 0) {
      this._tb.copy(position).sub(sp);
      projT = this._tb.dot(this._tv) / (segLen * segLen);
    }
    projT = Math.min(1, Math.max(0, projT));
    const startDist = nearestIndex === 0 ? 0 : this.cumulativeLengths[nearestIndex - 1];
    const distance = startDist + segLen * projT;
    const normalized = distance / this.totalLength;
    const checkpointIndex = Math.floor((normalized % 1) * this.checkpointCount);
    return {
      distance,
      normalized,
      checkpointIndex,
      onTrack: Math.sqrt(nearestDistSq) <= this.halfWidth,
      nearestIndex,
    };
  }
}

// --- Vehicle ---
const DEFAULT_STATS = {
  maxOnTrackSpeed: 55,
  maxReverseSpeed: -14,
  acceleration: 34,
  brakingForce: 52,
  turnRate: 1.6,
};

export class Vehicle {
  constructor(stats = {}) {
    this.stats = { ...DEFAULT_STATS, ...stats };
    this.position = new Vec3();
    this.quaternion = new Quat();
    this.velocity = 0;
    this.input = { forward: false, backward: false, left: false, right: false };

    this.offTrackAccelerationScalar = 0.45;
    this.offTrackTurnScalar = 0.55;
    this.offTrackMaxSpeed = 22;
    this.offTrackDrag = 0.86;
    this.rollingResistanceOnTrack = 0.985;
    this.rollingResistanceOffTrack = 0.93;

    this._dir = new Vec3();
    this._q = new Quat();
    this._lat = new Vec3();
  }
  setInput(state) { this.input = state; }
  setTransform(pos, quat) {
    this.position.copy(pos);
    this.quaternion.copy(quat);
  }
  halt() {
    this.velocity = 0;
    this.input = { forward: false, backward: false, left: false, right: false };
  }
  getSignedSpeed() { return this.velocity; }
  getForwardVector(out = new Vec3()) {
    return out.set(0, 0, 1).applyQuaternion(this.quaternion).normalize();
  }
  update(delta, onTrack = true) {
    const forwardPressed = this.input.forward ? 1 : 0;
    const backwardPressed = this.input.backward ? 1 : 0;
    const surfaceAccel = onTrack
      ? this.stats.acceleration
      : this.stats.acceleration * this.offTrackAccelerationScalar;

    if (forwardPressed) this.velocity += surfaceAccel * delta;
    if (backwardPressed) this.velocity -= this.stats.brakingForce * delta;

    if (!forwardPressed && !backwardPressed) {
      const resBase = onTrack ? this.rollingResistanceOnTrack : this.rollingResistanceOffTrack;
      this.velocity *= Math.pow(resBase, delta * 60);
      if (Math.abs(this.velocity) < 0.05) this.velocity = 0;
    }

    const maxFwd = onTrack ? this.stats.maxOnTrackSpeed : this.offTrackMaxSpeed;
    if (this.velocity > maxFwd) this.velocity = maxFwd;
    if (this.velocity < this.stats.maxReverseSpeed) this.velocity = this.stats.maxReverseSpeed;

    if (!onTrack && this.velocity > 0) {
      this.velocity *= Math.pow(this.offTrackDrag, delta * 60);
    }

    this._dir.set(0, 0, 1).applyQuaternion(this.quaternion).normalize();
    this.position.add(this._dir.multiplyScalar(this.velocity * delta));

    if (Math.abs(this.velocity) > 0.2) {
      const turnInput = (this.input.left ? 1 : 0) - (this.input.right ? 1 : 0);
      if (turnInput !== 0) {
        const turnScalar = onTrack ? 1 : this.offTrackTurnScalar;
        const speedFactor = Math.min(1, Math.abs(this.velocity) / (this.stats.maxOnTrackSpeed * 0.95));
        const grip = onTrack ? 0.62 : 0.5;
        const response = Math.max(0.2, speedFactor * grip);
        const angVel = turnInput * this.stats.turnRate * turnScalar * response * Math.sign(this.velocity);
        this._q.setFromAxisAngle(Y_AXIS, angVel * delta);
        this.quaternion.multiply(this._q);
      }
    }
  }
  applyCollisionResponse(normal, strength) {
    this._lat.copy(normal);
    this._lat.y = 0;
    const len = this._lat.length();
    if (len === 0) return;
    this._lat.multiplyScalar(1 / len);
    const pushDist = Math.max(0.1, strength * 0.6);
    this.position.addScaledVector(this._lat, pushDist);
    this.position.y = Math.max(0.35, this.position.y);
    if (this.velocity > 0) {
      this.velocity *= 0.82;
      this.velocity = Math.min(this.velocity + strength * 6, this.stats.maxOnTrackSpeed * 1.05);
    }
    const forward = this.getForwardVector(this._dir);
    const deflectSign = Math.sign(this._lat.cross(forward).y || 1);
    const deflectAmount = strength * 0.12 * deflectSign;
    this._q.setFromAxisAngle(Y_AXIS, deflectAmount);
    this.quaternion.multiply(this._q);
  }
}

// --- Seeded AIController (matching upstream AIController.ts verbatim) ---
class AIController {
  constructor(track, vehicle, profile, rng) {
    this.track = track;
    this.vehicle = vehicle;
    this.profile = profile;
    this.rng = rng;
    this.maxOffset = Math.max(2.5, this.track.getHalfWidth() - 1.6);

    const randFloatSpread = (range) => range * (0.5 - this.rng());
    const randFloat = (low, high) => low + this.rng() * (high - low);

    this.lateralOffset = randFloatSpread(2);
    this.targetLateralOffset = this.lateralOffset;
    this.lateralTimer = randFloat(1.2, 3.6);
    this.speedMultiplier = 1;
    this.speedTimer = randFloat(1.5, 3.2);
    this.jitterPhase = this.rng() * Math.PI * 2;

    this._fwd = new Vec3();
    this._toTarget = new Vec3();
    this._target = new Vec3();
    this._side = new Vec3();
  }
  update(delta) {
    const randFloatSpread = (range) => range * (0.5 - this.rng());
    const randFloat = (low, high) => low + this.rng() * (high - low);
    const progress = this.track.getProgress(this.vehicle.position);
    const speed = Math.abs(this.vehicle.getSignedSpeed());

    this.lateralTimer -= delta;
    if (this.lateralTimer <= 0) {
      this.targetLateralOffset = clamp(
        this.targetLateralOffset + randFloatSpread(this.maxOffset * 0.6),
        -this.maxOffset,
        this.maxOffset
      );
      this.lateralTimer = randFloat(1.2, 3.6);
    }
    this.lateralOffset = damp(this.lateralOffset, this.targetLateralOffset, 4.2, delta);

    this.speedTimer -= delta;
    if (this.speedTimer <= 0) {
      const aggressiveFactor = mapLinear(this.profile.corneringSensitivity, 0.6, 1.4, 1.08, 0.92);
      this.speedMultiplier = clamp(randFloat(0.82, 1.15) * aggressiveFactor, 0.75, 1.2);
      this.speedTimer = randFloat(1.4, 3.5);
    }
    this.jitterPhase += delta * randFloat(1.6, 2.4);
    const jitter = Math.sin(this.jitterPhase) * 0.35;

    const dynamicLookAhead = this.profile.lookAheadDistance + speed * delta * 6.5;
    const desiredDist = (progress.distance + dynamicLookAhead) % this.track.getTotalLength();
    const targetPoint = this.track.getPointAtDistance(desiredDist, this._target);
    const tangent = this.track.getDirectionAtDistance(desiredDist, this._fwd).normalize();

    this._side.crossVectors(UP, tangent).normalize();
    const clampedOffset = clamp(this.lateralOffset + jitter, -this.maxOffset, this.maxOffset);
    targetPoint.addScaledVector(this._side, clampedOffset);

    const forward = this.vehicle.getForwardVector(this._fwd);
    const toTarget = this._toTarget.copy(targetPoint).sub(this.vehicle.position).normalize();
    const dot = clamp(forward.dot(toTarget), -1, 1);
    const angleToTarget = Math.acos(dot);
    let crossY = forward.clone().cross(toTarget).y;

    const input = { forward: false, backward: false, left: false, right: false };
    const baseSpeed = this.profile.targetSpeedKph / 3.6;
    const cornerFactor = Math.max(0.32, 1 - angleToTarget * (this.profile.corneringSensitivity + Math.abs(clampedOffset) * 0.04));
    const lateralPenalty = 1 - Math.min(0.4, Math.abs(clampedOffset) / (this.maxOffset * 2.5));
    let desiredSpeed = baseSpeed * cornerFactor * lateralPenalty * this.speedMultiplier;

    if (!progress.onTrack) {
      desiredSpeed *= this.profile.recoveryBias * 0.6;
      this.targetLateralOffset *= 0.5;
      crossY *= 1.4;
    }
    desiredSpeed = Math.max(10, desiredSpeed);
    if (speed < desiredSpeed - 1.5) input.forward = true;
    else if (speed > desiredSpeed + 2.5) input.backward = true;

    const wanderInfluence = clamp(clampedOffset / this.maxOffset, -0.35, 0.35);
    crossY += wanderInfluence;
    if (crossY > 0.02) input.left = true;
    else if (crossY < -0.02) input.right = true;
    if (!progress.onTrack && Math.abs(crossY) < 0.15) {
      input.left = false;
      input.right = false;
    }
    this.vehicle.setInput(input);
  }
}

// --- RaceManager ---
const CHECKPOINT_POINTS = 150;
const LAP_COMPLETION_POINTS = 500;

class RaceManager {
  constructor(track, totalLaps) {
    this.track = track;
    this.totalLaps = totalLaps;
    this.checkpointCount = track.getCheckpointCount();
    this.states = new Map();
  }
  registerRacer(id) {
    this.states.set(id, {
      lap: 1,
      finished: false,
      lastNormalized: 0,
      totalDistance: 0,
      checkpointIndex: 0,
      checkpointsCleared: 0,
      onTrack: true,
      score: 0,
    });
  }
  updateRacerProgress(id, progress) {
    const state = this.states.get(id);
    const normalizedWrapped = ((progress.normalized % 1) + 1) % 1;
    const deltaNormalized = normalizedWrapped - state.lastNormalized;
    let lapCompleted = false;
    if (!state.finished) {
      if (deltaNormalized < -0.5) {
        state.lap += 1;
        if (state.lap > this.totalLaps) {
          state.finished = true;
          state.lastNormalized = 1;
          state.score += LAP_COMPLETION_POINTS;
          lapCompleted = true;
        }
        if (!state.finished) {
          state.score += LAP_COMPLETION_POINTS;
          lapCompleted = true;
        }
      } else if (deltaNormalized > 0.5) {
        state.lap = Math.max(1, state.lap - 1);
      }
      if (progress.checkpointIndex !== state.checkpointIndex) {
        const diff = progress.checkpointIndex - state.checkpointIndex;
        const wrappedDiff = diff < 0 ? diff + this.checkpointCount : diff;
        const movingForward = deltaNormalized < 0.5;
        state.checkpointIndex = progress.checkpointIndex;
        if (movingForward && wrappedDiff > 0) {
          state.checkpointsCleared += wrappedDiff;
          state.score += wrappedDiff * CHECKPOINT_POINTS;
        }
      }
    }
    state.lastNormalized = state.finished ? 1 : normalizedWrapped;
    state.onTrack = progress.onTrack;
    const completedPortion = state.finished ? this.totalLaps : state.lap - 1 + state.lastNormalized;
    state.totalDistance = completedPortion * this.track.getTotalLength();
    return { state, lapCompleted };
  }
  getState(id) { return this.states.get(id); }
}

// --- Grid Configuration (exact GameWorld.ts) ---
const GRID = [
  {
    id: "player",
    lane: 0,
    row: 0,
    type: "player",
    stats: { maxOnTrackSpeed: 58, acceleration: 36, turnRate: 1.9 },
  },
  {
    id: "ari",
    lane: -1,
    row: 0,
    type: "ai",
    stats: { maxOnTrackSpeed: 62, acceleration: 39, turnRate: 2.3 },
    aiProfile: { id: "ari", targetSpeedKph: 220, lookAheadDistance: 14, corneringSensitivity: 1.05, recoveryBias: 0.6 },
  },
  {
    id: "nova",
    lane: 1,
    row: 0,
    type: "ai",
    stats: { maxOnTrackSpeed: 56, acceleration: 33, turnRate: 2.8 },
    aiProfile: { id: "nova", targetSpeedKph: 205, lookAheadDistance: 13, corneringSensitivity: 0.85, recoveryBias: 0.7 },
  },
  {
    id: "rhett",
    lane: 0,
    row: 1,
    type: "ai",
    stats: { maxOnTrackSpeed: 54, acceleration: 38, turnRate: 2.1 },
    aiProfile: { id: "rhett", targetSpeedKph: 195, lookAheadDistance: 10, corneringSensitivity: 1.05, recoveryBias: 0.8 },
  },
];

// Cache tracks by mapId
const TRACK_CACHE = new Map();
export function getTrack(mapId) {
  if (!TRACK_CACHE.has(mapId)) {
    const cfg = MAPS[mapId];
    if (!cfg) throw new Error(`Unknown map: ${mapId}`);
    TRACK_CACHE.set(mapId, new Track(cfg));
  }
  return TRACK_CACHE.get(mapId);
}

export class HeadlessWorld {
  constructor(mapId, seed = 42, totalLaps = TOTAL_LAPS_DEFAULT) {
    this.mapId = mapId;
    this.seed = seed;
    this.totalLaps = totalLaps;
    this.track = getTrack(mapId);
    this.raceManager = new RaceManager(this.track, totalLaps);
    this.rng = makeRng(seed);
    this.racers = [];
    this.aiControllers = [];
    this.tick = 0;
    this.remainingTime = RACE_DURATION;
    this.raceOver = false;
    this.playerCollisions = 0;
    this.offTrackTicks = 0;
    this.maxSpeedMs = 0;
    this.speedSum = 0;
    this.lapTimesS = [];
    this._lastLapTick = 0;
    this._colVec = new Vec3();
    this._colOpp = new Vec3();

    const startPos = this.track.getStartPosition();
    const startDir = this.track.getStartDirection();
    const startQuat = new Quat().setFromUnitVectors(FORWARD_REF, startDir);
    const right = startDir.clone().cross(UP).normalize();
    const laneSpacing = 4.2;
    const rowSpacing = 6.5;

    for (const slot of GRID) {
      const v = new Vehicle(slot.stats);
      const offSide = right.clone().multiplyScalar(laneSpacing * slot.lane);
      const offRow = startDir.clone().multiplyScalar(-rowSpacing * slot.row);
      const pos = startPos.clone().add(offSide).add(offRow);
      pos.y = 0.4;
      v.setTransform(pos, startQuat);
      this.racers.push({ id: slot.id, vehicle: v, type: slot.type });
      this.raceManager.registerRacer(slot.id);
      if (slot.type === "ai") {
        this.aiControllers.push(new AIController(this.track, v, slot.aiProfile, this.rng));
      }
      if (slot.id === "player") this.player = v;
    }
  }

  step(actionCode) {
    if (this.raceOver) return;
    this.tick += 1;
    this.remainingTime = Math.max(0, this.remainingTime - FIXED_DT);
    if (this.remainingTime <= 0) {
      this.raceOver = true;
      for (const r of this.racers) r.vehicle.halt();
      return;
    }

    this.player.setInput(decodeAction(actionCode));
    for (const c of this.aiControllers) c.update(FIXED_DT);
    for (const r of this.racers) {
      const onTrack = this.track.isPointOnTrack(r.vehicle.position);
      r.vehicle.update(FIXED_DT, onTrack);
    }

    // Resolve collisions
    const n = this.racers.length;
    const rSq = COLLISION_RADIUS * COLLISION_RADIUS;
    for (let i = 0; i < n; i++) {
      const a = this.racers[i];
      for (let j = i + 1; j < n; j++) {
        const b = this.racers[j];
        this._colVec.copy(b.vehicle.position).sub(a.vehicle.position);
        this._colVec.y = 0;
        const dSq = this._colVec.lengthSq();
        if (dSq === 0 || dSq >= rSq) continue;
        const d = Math.sqrt(dSq);
        this._colVec.multiplyScalar(1 / d);
        this._colOpp.copy(this._colVec).multiplyScalar(-1);
        const pen = (COLLISION_RADIUS - d) * 0.5;
        a.vehicle.applyCollisionResponse(this._colOpp, pen);
        b.vehicle.applyCollisionResponse(this._colVec, pen);
        if (a.id === "player" || b.id === "player") {
          this.playerCollisions += 1;
        }
      }
    }

    let playerFinishedNow = false;
    for (const r of this.racers) {
      const progress = this.track.getProgress(r.vehicle.position);
      const res = this.raceManager.updateRacerProgress(r.id, progress);
      if (r.id === "player") {
        if (!progress.onTrack) this.offTrackTicks += 1;
        const spd = Math.max(0, r.vehicle.velocity);
        if (spd > this.maxSpeedMs) this.maxSpeedMs = spd;
        this.speedSum += spd;
        if (res.lapCompleted) {
          this.lapTimesS.push(Number(((this.tick - this._lastLapTick) * FIXED_DT).toFixed(4)));
          this._lastLapTick = this.tick;
        }
        if (res.state.finished) playerFinishedNow = true;
      }
    }
    if (playerFinishedNow) {
      this.raceOver = true;
    }
  }

  getPlayerStatus() {
    const s = this.raceManager.getState("player");
    return {
      lap: s.lap,
      finished: s.finished,
      score: s.score,
      checkpointsCleared: s.checkpointsCleared,
      totalDistance: s.totalDistance,
      onTrack: s.onTrack,
      lastNormalized: s.lastNormalized,
    };
  }

  stateHash() {
    const h = createHash("sha256");
    const ps = this.raceManager.getState("player");
    h.update(`${this.mapId}|${this.seed}|${this.totalLaps}|${this.tick}|${ps.finished}|${ps.lap}|${ps.score}|${ps.checkpointsCleared}|${this.playerCollisions}|${this.offTrackTicks}\n`);
    for (const r of this.racers) {
      const p = r.vehicle.position;
      const q = r.vehicle.quaternion;
      const rs = this.raceManager.getState(r.id);
      h.update(`${r.id}:${p.x.toFixed(9)},${p.y.toFixed(9)},${p.z.toFixed(9)}|${q.x.toFixed(9)},${q.y.toFixed(9)},${q.z.toFixed(9)},${q.w.toFixed(9)}|${r.vehicle.velocity.toFixed(9)}|${rs.score}|${rs.checkpointsCleared}\n`);
    }
    return "sha256:" + h.digest("hex");
  }
}

export function hashActions(actions) {
  return "sha256:" + createHash("sha256").update(JSON.stringify(actions)).digest("hex");
}

export function replayActions(mapId, seed, totalLaps, actions) {
  const world = new HeadlessWorld(mapId, seed, totalLaps);
  for (let i = 0; i < actions.length; i++) {
    world.step(actions[i]);
    if (world.raceOver) break;
  }
  const ps = world.getPlayerStatus();
  return {
    finished: ps.finished,
    finishTicks: world.tick,
    finishTimeS: Number((world.tick * FIXED_DT).toFixed(4)),
    lapTimesS: world.lapTimesS,
    score: ps.score,
    checkpointsCleared: ps.checkpointsCleared,
    collisions: world.playerCollisions,
    offTrackTicks: world.offTrackTicks,
    avgSpeedMs: world.tick > 0 ? Number((world.speedSum / world.tick).toFixed(3)) : 0,
    maxSpeedMs: Number(world.maxSpeedMs.toFixed(3)),
    determinismHash: world.stateHash(),
    actionsSha256: hashActions(actions),
  };
}
