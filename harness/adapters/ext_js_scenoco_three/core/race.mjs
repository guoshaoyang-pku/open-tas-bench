import { createRng } from './rng.mjs';

// Faithful headless port of RomaRogov/scenoco-three examples/race (commit b3e893a7)
// Exact knots from examples/race/src/scenes/Race.tsx
export const TRACK_KNOTS = [
  [0, 0],
  [45, 0],
  [70, -20],
  [65, -60],
  [30, -75],
  [-10, -65],
  [-40, -75],
  [-65, -50],
  [-55, -15],
  [-30, 5],
];

export const RACE_CONST = {
  tickRateHz: 60,
  dt: 1 / 60,
  laps: 3,
  kerbEdge: 5.9,
  topSpeed: 34,
  acceleration: 14,
  braking: 28,
  reverseSpeed: 8,
  rolling: 0.35,
  turnRate: 1.7,
  fullTurnSpeed: 9,
  grip: 7,
  grassTopSpeed: 0.45,
  grassDrag: 0.9,
  samples: 600,
};

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    2 * p1 +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

function buildTrack() {
  const n = TRACK_KNOTS.length;
  const total = RACE_CONST.samples;
  const pts = [];
  let len = 0;
  for (let i = 0; i < total; i++) {
    const u = (i / total) * n;
    const seg = Math.floor(u) % n;
    const t = u - Math.floor(u);
    const p0 = TRACK_KNOTS[(seg - 1 + n) % n];
    const p1 = TRACK_KNOTS[seg];
    const p2 = TRACK_KNOTS[(seg + 1) % n];
    const p3 = TRACK_KNOTS[(seg + 2) % n];
    const x = catmullRom(p0[0], p1[0], p2[0], p3[0], t);
    const z = catmullRom(p0[1], p1[1], p2[1], p3[1], t);
    if (i > 0) len += Math.hypot(x - pts[i - 1].x, z - pts[i - 1].z);
    pts.push({ x, z, s: len });
  }
  len += Math.hypot(pts[0].x - pts[total - 1].x, pts[0].z - pts[total - 1].z);
  for (let i = 0; i < total; i++) {
    const prev = pts[(i - 1 + total) % total];
    const next = pts[(i + 1) % total];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const tl = Math.hypot(tx, tz) || 1;
    pts[i].tx = tx / tl;
    pts[i].tz = tz / tl;
    pts[i].nx = pts[i].tz;
    pts[i].nz = -pts[i].tx;
  }
  return { pts, length: len };
}

export const TRACK = buildTrack();

export function sampleTrackAtS(s) {
  const L = TRACK.length;
  let w = s % L;
  if (w < 0) w += L;
  const pts = TRACK.pts;
  let lo = 0;
  let hi = pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid].s <= w) lo = mid;
    else hi = mid - 1;
  }
  const p = pts[lo];
  const next = pts[(lo + 1) % pts.length];
  const segLen = lo === pts.length - 1 ? L - p.s : next.s - p.s;
  const t = segLen > 1e-6 ? (w - p.s) / segLen : 0;
  const x = p.x + (next.x - p.x) * t;
  const z = p.z + (next.z - p.z) * t;
  const tx = p.tx + (next.tx - p.tx) * t;
  const tz = p.tz + (next.tz - p.tz) * t;
  const tl = Math.hypot(tx, tz) || 1;
  const ntx = tx / tl;
  const ntz = tz / tl;
  return { x, z, tx: ntx, tz: ntz, nx: ntz, nz: -ntx, s: w };
}

export class RaceSim {
  constructor(seed = 42) {
    this.seed = seed;
    this.rng = createRng(seed);
    this.frame = 0;
    this.time = 0;
    this.startLane = (this.rng() - 0.5) * 5.0;
    this.startS = this.rng() * 1.5;
    const sp = sampleTrackAtS(this.startS);
    this.x = sp.x + sp.nx * this.startLane;
    this.z = sp.z + sp.nz * this.startLane;
    this.yaw = Math.atan2(sp.tx, sp.tz);
    this.vx = 0;
    this.vz = 0;
    this.closestIdx = 0;
    this.s = sp.s;
    this.prevS = sp.s;
    this.offset = this.startLane;
    this.laps = 0;
    this.totalProgress = 0;
    this.offRoadFrames = 0;
    this.finished = false;
    this.endReason = null;
    this.updateTrackPosition();
  }

  get forwardX() { return Math.sin(this.yaw); }
  get forwardZ() { return Math.cos(this.yaw); }
  get speed() { return this.vx * this.forwardX + this.vz * this.forwardZ; }
  get offRoad() { return Math.abs(this.offset) > RACE_CONST.kerbEdge; }

  updateTrackPosition() {
    const pts = TRACK.pts;
    const n = pts.length;
    let bestIdx = this.closestIdx;
    let bestD2 = Infinity;
    for (let d = -25; d <= 25; d++) {
      const i = (this.closestIdx + d + n) % n;
      const dx = this.x - pts[i].x;
      const dz = this.z - pts[i].z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }
    if (bestD2 > 400) {
      for (let i = 0; i < n; i++) {
        const dx = this.x - pts[i].x;
        const dz = this.z - pts[i].z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestIdx = i;
        }
      }
    }
    this.closestIdx = bestIdx;
    const p = pts[bestIdx];
    this.prevS = this.s;
    this.s = p.s;
    this.offset = (this.x - p.x) * p.nx + (this.z - p.z) * p.nz;

    const L = TRACK.length;
    const ds = this.s - this.prevS;
    if (ds < -L / 2) this.laps += 1;
    else if (ds > L / 2) this.laps = Math.max(0, this.laps - 1);
    this.totalProgress = this.laps * L + this.s - this.startS;
    if (this.laps >= RACE_CONST.laps) {
      this.finished = true;
      this.endReason = 'finished';
    }
  }

  step(action) {
    if (this.finished) return;
    const dt = RACE_CONST.dt;
    this.frame += 1;
    this.time += dt;

    const fx = this.forwardX;
    const fz = this.forwardZ;
    const sx = fz;
    const sz = -fx;

    let along = this.vx * fx + this.vz * fz;
    let across = this.vx * sx + this.vz * sz;

    const offRoad = this.offRoad;
    if (offRoad) this.offRoadFrames += 1;
    const top = offRoad ? RACE_CONST.topSpeed * RACE_CONST.grassTopSpeed : RACE_CONST.topSpeed;
    const throttle = Math.max(-1, Math.min(1, Number(action?.throttle ?? 0)));
    const steer = Math.max(-1, Math.min(1, Number(action?.steer ?? 0)));

    if (throttle > 0) {
      along = along < 0
        ? along + RACE_CONST.braking * throttle * dt
        : Math.min(top, along + RACE_CONST.acceleration * throttle * dt);
    } else if (throttle < 0) {
      along = along > 0
        ? along + RACE_CONST.braking * throttle * dt
        : Math.max(-RACE_CONST.reverseSpeed, along + RACE_CONST.acceleration * throttle * dt);
    } else {
      along *= Math.exp(-RACE_CONST.rolling * dt);
    }

    if (offRoad) along *= Math.exp(-RACE_CONST.grassDrag * dt);
    if (along > top) along = along + (top - along) * (1 - Math.exp(-3 * dt));
    across *= Math.exp(-RACE_CONST.grip * dt);

    this.vx = fx * along + sx * across;
    this.vz = fz * along + sz * across;

    const turnScale = Math.max(0, Math.min(1, Math.abs(along) / RACE_CONST.fullTurnSpeed)) * Math.sign(along);
    this.yaw += -steer * RACE_CONST.turnRate * turnScale * dt;

    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.updateTrackPosition();
  }

  ahead(dist, side = 0) {
    const p = sampleTrackAtS(this.s + dist);
    return { x: p.x + p.nx * side, z: p.z + p.nz * side };
  }

  directionAhead(dist) {
    const p = sampleTrackAtS(this.s + dist);
    return { x: p.tx, z: p.tz };
  }

  worldToLocal(tx, tz) {
    const dx = tx - this.x;
    const dz = tz - this.z;
    const fx = this.forwardX;
    const fz = this.forwardZ;
    return { x: dx * fz - dz * fx, z: dx * fx + dz * fz };
  }

  snapshot() {
    return {
      frame: this.frame,
      timeS: Number(this.time.toFixed(4)),
      laps: this.laps,
      progress: Number(this.totalProgress.toFixed(3)),
      offRoadFrames: this.offRoadFrames,
      finished: this.finished,
      endReason: this.endReason,
      x: Number(this.x.toFixed(4)),
      z: Number(this.z.toFixed(4)),
    };
  }
}
