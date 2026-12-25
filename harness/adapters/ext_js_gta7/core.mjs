// ../gta7/src/core/rng.ts
function hashSeed(worldSeed, ...tags) {
  let h = (2166136261 ^ (worldSeed | 0)) >>> 0;
  const mix = (n) => {
    h ^= n & 255;
    h = Math.imul(h, 16777619) >>> 0;
  };
  for (const tag of tags) {
    const s = String(tag);
    for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i));
    mix(59);
  }
  h = Math.imul(h ^ h >>> 16, 569420461) >>> 0;
  h = Math.imul(h ^ h >>> 15, 1935289751) >>> 0;
  return (h ^ h >>> 15) >>> 0;
}
function createRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a |= 0;
    a = a + 1831565813 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (min, max) => min + next() * (max - min),
    int: (min, max) => Math.floor(min + next() * (max - min + 1)),
    pick: (items) => items[Math.floor(next() * items.length)],
    chance: (p) => next() < p
  };
}

// ../gta7/node_modules/simplex-noise/dist/esm/simplex-noise.js
var SQRT3 = /* @__PURE__ */ Math.sqrt(3);
var SQRT5 = /* @__PURE__ */ Math.sqrt(5);
var F2 = 0.5 * (SQRT3 - 1);
var G2 = (3 - SQRT3) / 6;
var F3 = 1 / 3;
var G3 = 1 / 6;
var F4 = (SQRT5 - 1) / 4;
var G4 = (5 - SQRT5) / 20;
var fastFloor = (x) => Math.floor(x) | 0;
var grad2 = /* @__PURE__ */ new Float64Array([
  1,
  1,
  -1,
  1,
  1,
  -1,
  -1,
  -1,
  1,
  0,
  -1,
  0,
  1,
  0,
  -1,
  0,
  0,
  1,
  0,
  -1,
  0,
  1,
  0,
  -1
]);
function createNoise2D(random = Math.random) {
  const perm = buildPermutationTable(random);
  const permGrad2x = new Float64Array(perm).map((v) => grad2[v % 12 * 2]);
  const permGrad2y = new Float64Array(perm).map((v) => grad2[v % 12 * 2 + 1]);
  return function noise2D(x, y) {
    let n0 = 0;
    let n1 = 0;
    let n2 = 0;
    const s = (x + y) * F2;
    const i = fastFloor(x + s);
    const j = fastFloor(y + s);
    const t = (i + j) * G2;
    const X0 = i - t;
    const Y0 = j - t;
    const x0 = x - X0;
    const y0 = y - Y0;
    let i1, j1;
    if (x0 > y0) {
      i1 = 1;
      j1 = 0;
    } else {
      i1 = 0;
      j1 = 1;
    }
    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2;
    const y2 = y0 - 1 + 2 * G2;
    const ii = i & 255;
    const jj = j & 255;
    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 >= 0) {
      const gi0 = ii + perm[jj];
      const g0x = permGrad2x[gi0];
      const g0y = permGrad2y[gi0];
      t0 *= t0;
      n0 = t0 * t0 * (g0x * x0 + g0y * y0);
    }
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 >= 0) {
      const gi1 = ii + i1 + perm[jj + j1];
      const g1x = permGrad2x[gi1];
      const g1y = permGrad2y[gi1];
      t1 *= t1;
      n1 = t1 * t1 * (g1x * x1 + g1y * y1);
    }
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 >= 0) {
      const gi2 = ii + 1 + perm[jj + 1];
      const g2x = permGrad2x[gi2];
      const g2y = permGrad2y[gi2];
      t2 *= t2;
      n2 = t2 * t2 * (g2x * x2 + g2y * y2);
    }
    return 70 * (n0 + n1 + n2);
  };
}
function buildPermutationTable(random) {
  const tableSize = 512;
  const p = new Uint8Array(tableSize);
  for (let i = 0; i < tableSize / 2; i++) {
    p[i] = i;
  }
  for (let i = 0; i < tableSize / 2 - 1; i++) {
    const r = i + ~~(random() * (256 - i));
    const aux = p[i];
    p[i] = p[r];
    p[r] = aux;
  }
  for (let i = 256; i < tableSize; i++) {
    p[i] = p[i - 256];
  }
  return p;
}

// ../gta7/src/core/noise.ts
function makeNoise2D(seed) {
  const rng = createRng(seed);
  return createNoise2D(() => rng.next());
}
function fbm(noise, x, y, opts = {}) {
  const { octaves = 5, lacunarity = 2, gain = 0.5, frequency = 1 } = opts;
  let freq = frequency;
  let amp = 1;
  let sum = 0;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    const ox = o * 5.31;
    const oy = o * 9.17;
    sum += amp * noise(x * freq + ox, y * freq + oy);
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return sum / norm;
}

// ../gta7/src/world/biome.ts
var BIOME_THRESHOLDS = {
  seaLevel: 0.35,
  // elevation below this is water
  urbanCore: 0.78,
  urban: 0.58,
  suburb: 0.32
};
var BIOMES = {
  water: {
    id: "water",
    buildingDensity: 0,
    heightRange: [0, 0],
    lotSize: 0,
    trafficDensity: 0,
    pedDensity: 0,
    palette: [],
    facades: [],
    propDensity: 0,
    props: []
  },
  rural: {
    id: "rural",
    buildingDensity: 0.15,
    heightRange: [5, 11],
    lotSize: 64,
    trafficDensity: 0.2,
    pedDensity: 0.1,
    palette: [7036239, 8022613, 6181702, 8614486],
    facades: ["brick"],
    // low houses/barns
    propDensity: 0.55,
    props: ["tree"]
    // leafy
  },
  suburb: {
    id: "suburb",
    buildingDensity: 0.5,
    heightRange: [8, 20],
    lotSize: 40,
    trafficDensity: 0.5,
    pedDensity: 0.4,
    palette: [9080732, 10133677, 8159887, 10985365],
    facades: ["brick", "concrete"],
    // houses + small commercial
    propDensity: 0.45,
    props: ["tree", "hydrant"]
  },
  urban: {
    id: "urban",
    buildingDensity: 0.8,
    heightRange: [18, 46],
    lotSize: 30,
    trafficDensity: 0.85,
    pedDensity: 0.8,
    palette: [3883602, 4410462, 5002858, 6186098],
    facades: ["glass", "concrete"],
    // mid-rise offices + towers
    propDensity: 0.35,
    props: ["hydrant", "bench", "tree"]
  },
  urbanCore: {
    id: "urbanCore",
    buildingDensity: 0.95,
    heightRange: [40, 95],
    lotSize: 26,
    trafficDensity: 1,
    pedDensity: 1,
    palette: [3028032, 3752271, 3883602, 2832981],
    facades: ["glass"],
    // glass skyscrapers
    propDensity: 0.35,
    props: ["hydrant", "bench"]
  }
};
function classify(urbanity, elevation) {
  if (elevation < BIOME_THRESHOLDS.seaLevel) return "water";
  if (urbanity >= BIOME_THRESHOLDS.urbanCore) return "urbanCore";
  if (urbanity >= BIOME_THRESHOLDS.urban) return "urban";
  if (urbanity >= BIOME_THRESHOLDS.suburb) return "suburb";
  return "rural";
}

// ../gta7/src/systems/Collision.ts
function resolveCircleAabb(cx, cz, radius, box) {
  const closestX = Math.max(box.minX, Math.min(cx, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(cz, box.maxZ));
  const dx = cx - closestX;
  const dz = cz - closestZ;
  const distSq = dx * dx + dz * dz;
  if (distSq > radius * radius) return { x: cx, z: cz };
  if (distSq > 1e-9) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    return { x: cx + dx / dist * push, z: cz + dz / dist * push };
  }
  const toLeft = cx - box.minX;
  const toRight = box.maxX - cx;
  const toTop = cz - box.minZ;
  const toBottom = box.maxZ - cz;
  const minPen = Math.min(toLeft, toRight, toTop, toBottom);
  if (minPen === toLeft) return { x: box.minX - radius, z: cz };
  if (minPen === toRight) return { x: box.maxX + radius, z: cz };
  if (minPen === toTop) return { x: cx, z: box.minZ - radius };
  return { x: cx, z: box.maxZ + radius };
}
function circleOverlap(ax, az, bx, bz, rSum) {
  const dx = ax - bx;
  const dz = az - bz;
  const distSq = dx * dx + dz * dz;
  if (distSq >= rSum * rSum) return null;
  if (distSq < 1e-9) return { nx: 1, nz: 0, depth: rSum };
  const dist = Math.sqrt(distSq);
  return { nx: dx / dist, nz: dz / dist, depth: rSum - dist };
}
function resolveCarImpulse(vn, ma, mb, e) {
  return -(1 + e) * vn / (1 / ma + 1 / mb);
}
function segHitsAabb(ax, az, bx, bz, box) {
  const dx = bx - ax;
  const dz = bz - az;
  let tmin = 0;
  let tmax = 1;
  if (Math.abs(dx) < 1e-9) {
    if (ax < box.minX || ax > box.maxX) return false;
  } else {
    let t1 = (box.minX - ax) / dx;
    let t2 = (box.maxX - ax) / dx;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }
  if (Math.abs(dz) < 1e-9) {
    if (az < box.minZ || az > box.maxZ) return false;
  } else {
    let t1 = (box.minZ - az) / dz;
    let t2 = (box.maxZ - az) / dz;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }
  return true;
}
function segmentBlocked(ax, az, bx, bz, boxes) {
  for (const box of boxes) if (segHitsAabb(ax, az, bx, bz, box)) return true;
  return false;
}

// ../gta7/src/systems/SpatialGrid.ts
var SpatialGrid = class {
  cells = /* @__PURE__ */ new Map();
  boxes = [];
  stamp;
  gen = 0;
  inv;
  constructor(boxes, cellSize) {
    this.inv = 1 / cellSize;
    this.stamp = new Int32Array(Math.max(16, boxes.length)).fill(-1);
    for (const b of boxes) this.insert(b);
  }
  /** Add a static box; returns an id used to `remove` it later (streaming). */
  insert(box) {
    const id = this.boxes.length;
    this.boxes.push(box);
    if (id >= this.stamp.length) {
      const grown = new Int32Array(this.stamp.length * 2).fill(-1);
      grown.set(this.stamp);
      this.stamp = grown;
    }
    this.forEachCell(box, (k) => {
      const cell = this.cells.get(k);
      if (cell) cell.push(id);
      else this.cells.set(k, [id]);
    });
    return id;
  }
  /** Remove a previously inserted box by id (no-op if already removed). */
  remove(id) {
    const box = this.boxes[id];
    if (!box) return;
    this.forEachCell(box, (k) => {
      const cell = this.cells.get(k);
      if (!cell) return;
      const at = cell.indexOf(id);
      if (at >= 0) cell.splice(at, 1);
      if (cell.length === 0) this.cells.delete(k);
    });
    this.boxes[id] = null;
  }
  /** Push a circle out of any nearby box. Drop-in for `resolveCircle`. */
  resolve(cx, cz, radius) {
    let x = cx;
    let z = cz;
    const gen = ++this.gen;
    const ix0 = Math.floor((cx - radius) * this.inv);
    const ix1 = Math.floor((cx + radius) * this.inv);
    const iz0 = Math.floor((cz - radius) * this.inv);
    const iz1 = Math.floor((cz + radius) * this.inv);
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const cell = this.cells.get(key(ix, iz));
        if (!cell) continue;
        for (const bi of cell) {
          if (this.stamp[bi] === gen) continue;
          this.stamp[bi] = gen;
          const box = this.boxes[bi];
          if (!box) continue;
          const r = resolveCircleAabb(x, z, radius, box);
          x = r.x;
          z = r.z;
        }
      }
    }
    return { x, z };
  }
  forEachCell(box, fn) {
    const ix0 = Math.floor(box.minX * this.inv);
    const ix1 = Math.floor(box.maxX * this.inv);
    const iz0 = Math.floor(box.minZ * this.inv);
    const iz1 = Math.floor(box.maxZ * this.inv);
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        fn(key(ix, iz));
      }
    }
  }
};
function key(ix, iz) {
  return ix + 4096 << 13 | iz + 4096;
}

// ../gta7/src/world/City.ts
var DEFAULT_CITY = {
  seed: 1971,
  grid: 8,
  blockSize: 42,
  roadWidth: 16,
  chunkBlocks: 4
  // 8x8 grid → 2x2 generation chunks
};
function metrics(config) {
  const cell = config.blockSize + config.roadWidth;
  const extent = config.grid * cell + config.roadWidth;
  return { cell, extent, half: extent / 2 };
}
function makeWorldFields(seed) {
  return { urbanity: makeNoise2D(hashSeed(seed, "urbanity")) };
}
var URBANITY_FREQ = 0.012;
function urbanityAt(fields, wx, wz) {
  const n = fbm(fields.urbanity, wx, wz, { octaves: 4, frequency: URBANITY_FREQ });
  return Math.max(0, Math.min(1, 0.5 + n * 1.35));
}
function generateChunk(cx, cz, config = DEFAULT_CITY, fields = makeWorldFields(config.seed)) {
  const { grid, blockSize, roadWidth, chunkBlocks } = config;
  const { cell, half } = metrics(config);
  const rng = createRng(hashSeed(config.seed, cx, cz));
  const buildings = [];
  const colliders = [];
  const props = [];
  for (let bi = 0; bi < chunkBlocks; bi++) {
    for (let bj = 0; bj < chunkBlocks; bj++) {
      const gi = cx * chunkBlocks + bi;
      const gj = cz * chunkBlocks + bj;
      if (gi >= grid || gj >= grid) continue;
      const blockX = gi * cell + roadWidth - half;
      const blockZ = gj * cell + roadWidth - half;
      const u = urbanityAt(fields, blockX + blockSize / 2, blockZ + blockSize / 2);
      const biome = BIOMES[classify(u, 1)];
      addBlock(blockX, blockZ, blockSize, rng, biome, buildings, colliders);
      addProps(blockX, blockZ, blockSize, rng, biome, colliders, props);
    }
  }
  return { buildings, colliders, props };
}
function generateCity(config = DEFAULT_CITY) {
  const { grid, blockSize, roadWidth, chunkBlocks } = config;
  const { cell, extent, half } = metrics(config);
  const roadCenters = [];
  for (let i = 0; i <= grid; i++) {
    roadCenters.push(i * cell + roadWidth / 2 - half);
  }
  const buildings = [];
  const colliders = [];
  const props = [];
  const fields = makeWorldFields(config.seed);
  const chunksPerSide = Math.ceil(grid / chunkBlocks);
  for (let cx = 0; cx < chunksPerSide; cx++) {
    for (let cz = 0; cz < chunksPerSide; cz++) {
      const chunk = generateChunk(cx, cz, config, fields);
      buildings.push(...chunk.buildings);
      colliders.push(...chunk.colliders);
      props.push(...chunk.props);
    }
  }
  const laneOffset = roadWidth / 4;
  const lanes = buildLanes(roadCenters, half, laneOffset);
  const streetlights = buildStreetlights(roadCenters, roadWidth);
  const parkingRng = createRng(hashSeed(config.seed, "parking"));
  const parkingSpots = buildParkingSpots(roadCenters, cell, blockSize, roadWidth, half, parkingRng, colliders);
  const mid = roadCenters[Math.floor(roadCenters.length / 2)];
  return {
    config,
    cell,
    extent,
    half,
    roadCenters,
    laneOffset,
    buildings,
    colliders,
    grid: new SpatialGrid(colliders, cell),
    lanes,
    streetlights,
    props,
    parkingSpots,
    center: { x: mid, z: mid }
  };
}
function jitterBrightness(hex, rng, amt) {
  const f = 1 + (rng.next() * 2 - 1) * amt;
  const ch = (shift) => {
    const v = Math.round((hex >> shift & 255) * f);
    return v < 0 ? 0 : v > 255 ? 255 : v;
  };
  return ch(16) << 16 | ch(8) << 8 | ch(0);
}
function addBlock(originX, originZ, size, rng, biome, buildings, colliders) {
  if (biome.buildingDensity <= 0) return;
  const margin = 3;
  const lots = rng.chance(0.3 + biome.buildingDensity * 0.5) ? 2 : 1;
  const lotSize = size / lots;
  const [hMin, hMax] = biome.heightRange;
  for (let li = 0; li < lots; li++) {
    for (let lj = 0; lj < lots; lj++) {
      if (!rng.chance(biome.buildingDensity)) continue;
      const lotX = originX + li * lotSize;
      const lotZ = originZ + lj * lotSize;
      const width = lotSize - margin * 2;
      const depth = lotSize - margin * 2;
      if (width < 4 || depth < 4) continue;
      const cx = lotX + lotSize / 2;
      const cz = lotZ + lotSize / 2;
      const height = rng.range(hMin, hMax);
      const style = rng.pick(biome.facades);
      const color = jitterBrightness(rng.pick(biome.palette), rng, 0.18);
      buildings.push({ cx, cz, width, depth, height, color, style });
      const hw = width / 2;
      const hd = depth / 2;
      colliders.push({ minX: cx - hw, minZ: cz - hd, maxX: cx + hw, maxZ: cz + hd });
    }
  }
}
function addProps(originX, originZ, size, rng, biome, colliders, props) {
  if (biome.propDensity <= 0 || biome.props.length === 0) return;
  const inset = 1.6;
  const slots = Math.max(2, Math.floor(size / 9));
  const span = size - inset * 2;
  for (let edge = 0; edge < 4; edge++) {
    for (let k = 1; k < slots; k++) {
      if (!rng.chance(biome.propDensity)) continue;
      const t = k / slots * span + inset;
      let x;
      let z;
      if (edge === 0) {
        x = originX + inset;
        z = originZ + t;
      } else if (edge === 1) {
        x = originX + size - inset;
        z = originZ + t;
      } else if (edge === 2) {
        x = originX + t;
        z = originZ + inset;
      } else {
        x = originX + t;
        z = originZ + size - inset;
      }
      x += rng.range(-0.8, 0.8);
      z += rng.range(-0.8, 0.8);
      if (insideAnyCollider(x, z, colliders, 0.6)) continue;
      props.push({ x, z, type: rng.pick(biome.props), rot: rng.range(0, Math.PI * 2) });
    }
  }
}
function buildLanes(roadCenters, half, laneOffset) {
  const lanes = [];
  for (let i = 1; i < roadCenters.length - 1; i++) {
    const fixed = roadCenters[i];
    if (Math.abs(fixed) > half) continue;
    lanes.push({ axis: "x", fixed: fixed - laneOffset, dir: 1 });
    lanes.push({ axis: "x", fixed: fixed + laneOffset, dir: -1 });
    lanes.push({ axis: "z", fixed: fixed - laneOffset, dir: -1 });
    lanes.push({ axis: "z", fixed: fixed + laneOffset, dir: 1 });
  }
  return lanes;
}
function buildStreetlights(roadCenters, roadWidth) {
  const curb = roadWidth / 2 + 1.2;
  const lights = [];
  for (const x of roadCenters) {
    for (const z of roadCenters) {
      lights.push({ x: x + curb, z: z + curb });
    }
  }
  return lights;
}
function buildParkingSpots(roadCenters, cell, blockSize, roadWidth, half, rng, colliders) {
  const offset = roadWidth / 2 + 0.3;
  const fill = 0.22;
  const grid = roadCenters.length - 1;
  const spots = [];
  const blockCenter = (b) => b * cell + roadWidth + blockSize / 2 - half;
  const tryAdd = (x, z, heading) => {
    if (!rng.chance(fill)) return;
    if (insideAnyCollider(x, z, colliders, 2)) return;
    spots.push({ x, z, heading });
  };
  for (const rc of roadCenters) {
    for (let b = 0; b < grid; b++) {
      const along = blockCenter(b);
      const sx = rng.chance(0.5) ? 1 : -1;
      tryAdd(rc + sx * offset, along, rng.chance(0.5) ? Math.PI / 2 : -Math.PI / 2);
      const sz = rng.chance(0.5) ? 1 : -1;
      tryAdd(along, rc + sz * offset, rng.chance(0.5) ? 0 : Math.PI);
    }
  }
  return spots;
}
function insideAnyCollider(x, z, colliders, pad) {
  for (const c of colliders) {
    if (x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad) {
      return true;
    }
  }
  return false;
}

// ../gta7/src/core/math.ts
var clamp = (v, min, max) => v < min ? min : v > max ? max : v;
var lerp = (a, b, t) => a + (b - a) * t;
var damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
var leadTime = (gap, pursuerSpeed, targetSpeed, maxLead) => Math.min(maxLead, gap / Math.max(1e-3, pursuerSpeed + targetSpeed));
var pursuitSpeed = (gap, base, max, gain) => Math.min(max, base + Math.max(0, gap) * gain);

// ../gta7/src/vehicles/VehicleModel.ts
var DEFAULT_VEHICLE = {
  enginePower: 13,
  // lower accel: it takes a while to wind up to top speed
  brakePower: 34,
  reverseMaxSpeed: 16,
  maxSpeed: 90,
  // ~200 mph — fast enough that the readout matches the sensation
  drag: 0.06,
  // light drag so the high top speed is reachable
  rollingResistance: 4,
  turnRate: 2.7,
  gripSpeed: 9,
  gripNormal: 10,
  gripHandbrake: 0.7,
  handbrakeDrag: 4,
  handbrakeSteer: 1.4
};
var EPS = 1e-4;
function stepVehicle(state, input, cfg, dt) {
  const throttle = clamp(input.throttle, -1, 1);
  const steer = clamp(input.steer, -1, 1);
  let { vx, vz } = state;
  const cosH = Math.cos(state.heading);
  const sinH = Math.sin(state.heading);
  const fx = cosH;
  const fz = -sinH;
  const vForward = vx * fx + vz * fz;
  if (throttle !== 0) {
    const opposing = vForward > EPS && throttle < 0 || vForward < -EPS && throttle > 0;
    const accel = opposing ? cfg.brakePower : cfg.enginePower;
    vx += fx * throttle * accel * dt;
    vz += fz * throttle * accel * dt;
  }
  const speed = Math.hypot(vx, vz);
  if (speed > 1e-5) {
    const decel = (cfg.rollingResistance + (input.handbrake ? cfg.handbrakeDrag : 0)) * dt;
    const factor = Math.max(0, 1 - decel / speed);
    vx *= factor;
    vz *= factor;
  }
  vx -= vx * cfg.drag * dt;
  vz -= vz * cfg.drag * dt;
  const authority = clamp(Math.hypot(vx, vz) / cfg.gripSpeed, 0, 1);
  const dir = vForward < -EPS && !input.handbrake ? -1 : 1;
  const steerMul = input.handbrake ? cfg.handbrakeSteer : 1;
  const heading = state.heading + steer * cfg.turnRate * authority * dir * steerMul * dt;
  const nfx = Math.cos(heading);
  const nfz = -Math.sin(heading);
  const nrx = Math.sin(heading);
  const nrz = Math.cos(heading);
  let forward = vx * nfx + vz * nfz;
  let lateral = vx * nrx + vz * nrz;
  const grip = input.handbrake ? cfg.gripHandbrake : cfg.gripNormal;
  lateral *= Math.exp(-grip * dt);
  forward = clamp(forward, -cfg.reverseMaxSpeed, cfg.maxSpeed);
  vx = nfx * forward + nrx * lateral;
  vz = nfz * forward + nrz * lateral;
  return { x: state.x + vx * dt, z: state.z + vz * dt, heading, vx, vz };
}
var speedOf = (s) => Math.hypot(s.vx, s.vz);
var lateralSpeedOf = (s) => s.vx * Math.sin(s.heading) + s.vz * Math.cos(s.heading);
var CAR_MAX_HEALTH = 100;
var DAMAGE_FREE_SPEED = 12;
var DAMAGE_SCALE = 1;
var MAX_SINGLE_IMPACT = CAR_MAX_HEALTH * 0.3;
var crashDamage = (impactSpeed) => Math.min(MAX_SINGLE_IMPACT, Math.max(0, Math.abs(impactSpeed) - DAMAGE_FREE_SPEED) * DAMAGE_SCALE);

// ../gta7/src/vehicles/profiles.ts
var tune = (over) => ({ ...DEFAULT_VEHICLE, ...over });
var PROFILES = [
  {
    id: "crown-vantage",
    manufacturer: "Crown",
    model: "Vantage",
    class: "sedan",
    shapeId: "sedan",
    mass: 1400,
    ...tune({})
    // the balanced baseline
  },
  {
    id: "komuter-bean",
    manufacturer: "Komuter",
    model: "Bean",
    class: "compact",
    shapeId: "compact",
    mass: 1e3,
    ...tune({ enginePower: 12, maxSpeed: 78, turnRate: 3.1, gripNormal: 11 })
    // zippy, low top end
  },
  {
    id: "velocci-strada",
    manufacturer: "Velocci",
    model: "Strada",
    class: "sports",
    shapeId: "sports",
    mass: 1200,
    ...tune({ enginePower: 16, maxSpeed: 102, turnRate: 3.1, gripNormal: 12, gripSpeed: 11 })
  },
  {
    id: "velocci-furia",
    manufacturer: "Velocci",
    model: "Furia",
    class: "super",
    shapeId: "sports",
    mass: 1300,
    ...tune({ enginePower: 19, brakePower: 40, maxSpeed: 118, turnRate: 3, gripNormal: 12.5, gripSpeed: 12 })
  },
  {
    id: "mosca-brute",
    manufacturer: "Mosca",
    model: "Brute",
    class: "muscle",
    shapeId: "sedan",
    mass: 1650,
    ...tune({ enginePower: 17, maxSpeed: 99, turnRate: 2.4, gripNormal: 8, gripHandbrake: 0.6 })
    // power, loose tail
  },
  {
    id: "delivr-boxer",
    manufacturer: "Delivr",
    model: "Boxer",
    class: "van",
    shapeId: "van",
    mass: 2400,
    ...tune({ enginePower: 10, maxSpeed: 74, turnRate: 2.1, gripNormal: 8 })
  },
  {
    id: "bunker-hauler",
    manufacturer: "Bunker",
    model: "Hauler",
    class: "truck",
    shapeId: "pickup",
    mass: 4500,
    ...tune({ enginePower: 8, brakePower: 26, maxSpeed: 62, turnRate: 1.9, gripNormal: 7, gripSpeed: 12 })
  }
];
var INTERCEPTOR = {
  id: "crown-interceptor",
  manufacturer: "Crown",
  model: "Interceptor",
  class: "interceptor",
  shapeId: "sports",
  mass: 1700,
  ...tune({ enginePower: 15, maxSpeed: 94, turnRate: 2.9, gripNormal: 11 })
};
var PLAYER_PROFILE = PROFILES[0];

// core_entry.ts
var DT = 1 / 60;
var TICK_RATE_HZ = 60;
var CAR_RADIUS = 1.9;
var LANE_CORRECT = 2.2;
var AI_RECOVER = 2.6;
var RESTITUTION = 0.4;
var POLICE_SPEED = 32;
var POLICE_MAX_SPEED = 82;
var POLICE_RUBBERBAND = 0.6;
var POLICE_ACCEL = 5;
var POLICE_SPAWN_DIST = 72;
var POLICE_LEASH = 150;
var POLICE_SIGHT = 70;
var POLICE_LEAD = 1.2;
var POLICE_PURSUE_W = 1;
var POLICE_SEP_RADIUS = 14;
var POLICE_SEP_W = 1.7;
var POLICE_AVOID_W = 3;
var POLICE_FEELER = CAR_RADIUS + 7;
var BUST_RADIUS = 8;
var BUST_SPEED = 4;
var BUST_FILL_TIME = 2;
var NUM_TRAFFIC = 12;
var NUM_POLICE = 3;
var NUM_CHECKPOINTS = 12;
var CHECKPOINT_RADIUS = 12;
var MIN_CHECKPOINT_DIST = 110;
var HORIZON_TICKS = 1800;
var ACTION_TOKENS = [
  "WN",
  "WL",
  "WR",
  "WLH",
  "WRH",
  "CN",
  "CL",
  "CR",
  "SN",
  "SL",
  "SR",
  "SNH"
];
var ACTION_MAP = {
  WN: { throttle: 1, steer: 0, handbrake: false },
  WL: { throttle: 1, steer: 1, handbrake: false },
  WR: { throttle: 1, steer: -1, handbrake: false },
  WLH: { throttle: 1, steer: 1, handbrake: true },
  WRH: { throttle: 1, steer: -1, handbrake: true },
  CN: { throttle: 0, steer: 0, handbrake: false },
  CL: { throttle: 0, steer: 1, handbrake: false },
  CR: { throttle: 0, steer: -1, handbrake: false },
  SN: { throttle: -1, steer: 0, handbrake: false },
  SL: { throttle: -1, steer: 1, handbrake: false },
  SR: { throttle: -1, steer: -1, handbrake: false },
  SNH: { throttle: -1, steer: 0, handbrake: true }
};
var worldCache = /* @__PURE__ */ new Map();
function getSimWorld(seed) {
  const cached = worldCache.get(seed);
  if (cached) return cached;
  const city = generateCity({ ...DEFAULT_CITY, seed });
  const cpRng = createRng(hashSeed(seed, "checkpoints"));
  const intersections = [];
  for (const rx of city.roadCenters) {
    for (const rz of city.roadCenters) {
      intersections.push({ x: rx, z: rz });
    }
  }
  const checkpoints = [];
  let prev = { x: city.center.x, z: city.center.z };
  for (let i = 0; i < NUM_CHECKPOINTS; i++) {
    const candidates = intersections.filter((pt) => {
      const d = Math.hypot(pt.x - prev.x, pt.z - prev.z);
      return d >= MIN_CHECKPOINT_DIST && d <= 260;
    });
    const pool = candidates.length > 0 ? candidates : intersections.filter(
      (pt) => Math.hypot(pt.x - prev.x, pt.z - prev.z) >= 50
    );
    const chosen = cpRng.pick(pool);
    checkpoints.push({ x: chosen.x, z: chosen.z });
    prev = chosen;
  }
  const world = { seed, city, checkpoints };
  worldCache.set(seed, world);
  return world;
}
function createInitialState(seed) {
  const world = getSimWorld(seed);
  const { city } = world;
  const cars = [];
  cars.push({
    x: city.center.x,
    z: city.center.z,
    heading: 0,
    vx: 0,
    vz: 0,
    role: "player",
    laneIndex: -1,
    cruise: 0,
    health: CAR_MAX_HEALTH,
    profile: PLAYER_PROFILE,
    mass: PLAYER_PROFILE.mass
  });
  const trafficRng = createRng(hashSeed(seed, "traffic"));
  const laneCount = city.lanes.length;
  for (let i = 0; i < NUM_TRAFFIC; i++) {
    const laneIndex = trafficRng.int(0, laneCount - 1);
    const lane = city.lanes[laneIndex];
    const profile = PROFILES[trafficRng.int(0, PROFILES.length - 1)];
    const cruise = trafficRng.range(10, 18);
    let x = 0;
    let z = 0;
    let heading = 0;
    for (let attempt = 0; attempt < 20; attempt++) {
      const along = trafficRng.range(-city.half + 20, city.half - 20);
      x = lane.axis === "x" ? along : lane.fixed;
      z = lane.axis === "z" ? along : lane.fixed;
      heading = lane.axis === "x" ? lane.dir === 1 ? 0 : Math.PI : lane.dir === 1 ? -Math.PI / 2 : Math.PI / 2;
      if (Math.hypot(x - city.center.x, z - city.center.z) > 28) break;
    }
    cars.push({
      x,
      z,
      heading,
      vx: Math.cos(heading) * cruise,
      vz: -Math.sin(heading) * cruise,
      role: "ai",
      laneIndex,
      cruise,
      health: CAR_MAX_HEALTH,
      profile,
      mass: profile.mass
    });
  }
  const policeRng = createRng(hashSeed(seed, "police"));
  for (let i = 0; i < NUM_POLICE; i++) {
    const angle = i / NUM_POLICE * Math.PI * 2 + policeRng.range(-0.3, 0.3);
    const tx = city.center.x + Math.cos(angle) * POLICE_SPAWN_DIST;
    const tz = city.center.z + Math.sin(angle) * POLICE_SPAWN_DIST;
    let bestX = city.roadCenters[0];
    let bestZ = city.roadCenters[0];
    let bestD = Infinity;
    for (const rx of city.roadCenters) {
      for (const rz of city.roadCenters) {
        const d = Math.hypot(rx - tx, rz - tz);
        if (d < bestD && d > 35) {
          bestD = d;
          bestX = rx;
          bestZ = rz;
        }
      }
    }
    const h = Math.atan2(-(city.center.z - bestZ), city.center.x - bestX);
    cars.push({
      x: bestX,
      z: bestZ,
      heading: h,
      vx: Math.cos(h) * POLICE_SPEED * 0.4,
      vz: -Math.sin(h) * POLICE_SPEED * 0.4,
      role: "police",
      laneIndex: -1,
      cruise: POLICE_SPEED,
      health: CAR_MAX_HEALTH,
      profile: INTERCEPTOR,
      mass: INTERCEPTOR.mass
    });
  }
  const state = {
    tick: 0,
    cars,
    distance: 0,
    objectivesCompleted: 0,
    checkpointIdx: 0,
    crashes: 0,
    buildingCrashes: 0,
    carCrashes: 0,
    driftScore: 0,
    driftTicks: 0,
    evasionTicks: 0,
    policeSeenTicks: 0,
    maxSpeed: 0,
    bustFill: 0,
    wasted: false,
    busted: false,
    score: 0,
    carImpactCooldown: 0,
    buildingImpactCooldown: 0
  };
  return { world, state };
}
function cloneState(s) {
  const cars = new Array(s.cars.length);
  for (let i = 0; i < s.cars.length; i++) {
    const c = s.cars[i];
    cars[i] = {
      x: c.x,
      z: c.z,
      heading: c.heading,
      vx: c.vx,
      vz: c.vz,
      role: c.role,
      laneIndex: c.laneIndex,
      cruise: c.cruise,
      health: c.health,
      profile: c.profile,
      mass: c.mass
    };
  }
  return {
    tick: s.tick,
    cars,
    distance: s.distance,
    objectivesCompleted: s.objectivesCompleted,
    checkpointIdx: s.checkpointIdx,
    crashes: s.crashes,
    buildingCrashes: s.buildingCrashes,
    carCrashes: s.carCrashes,
    driftScore: s.driftScore,
    driftTicks: s.driftTicks,
    evasionTicks: s.evasionTicks,
    policeSeenTicks: s.policeSeenTicks,
    maxSpeed: s.maxSpeed,
    bustFill: s.bustFill,
    wasted: s.wasted,
    busted: s.busted,
    score: s.score,
    carImpactCooldown: s.carImpactCooldown,
    buildingImpactCooldown: s.buildingImpactCooldown
  };
}
function normalizeAngle(a) {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}
function angleLerpLocal(a, b, t) {
  return a + normalizeAngle(b - a) * t;
}
function computeScore(s) {
  const terminalPenalty = s.wasted || s.busted ? 2500 : 0;
  return s.objectivesCompleted * 1e3 + s.distance * 0.5 + s.driftScore + s.evasionTicks * (10 / TICK_RATE_HZ) - s.crashes * 200 - terminalPenalty;
}
function stepSim(world, s, actionToken) {
  const { city, checkpoints } = world;
  const input = ACTION_MAP[actionToken];
  if (!input) {
    throw new Error(`Invalid action token: ${actionToken}`);
  }
  s.tick += 1;
  if (s.carImpactCooldown > 0) s.carImpactCooldown -= 1;
  if (s.buildingImpactCooldown > 0) s.buildingImpactCooldown -= 1;
  const player = s.cars[0];
  const prevX = player.x;
  const prevZ = player.z;
  if (!s.wasted && !s.busted) {
    const next = stepVehicle(player, input, player.profile, DT);
    player.x = next.x;
    player.z = next.z;
    player.heading = next.heading;
    player.vx = next.vx;
    player.vz = next.vz;
  } else {
    const speed2 = Math.hypot(player.vx, player.vz);
    const factor = Math.max(0, 1 - 6 * DT / Math.max(speed2, 1e-5));
    player.vx *= factor;
    player.vz *= factor;
    player.x += player.vx * DT;
    player.z += player.vz * DT;
  }
  const bBound = city.half - CAR_RADIUS - 1;
  for (let i = 1; i < s.cars.length; i++) {
    const c = s.cars[i];
    if (c.role === "ai") {
      const lane = city.lanes[c.laneIndex];
      const fx = lane.axis === "x" ? lane.dir : 0;
      const fz = lane.axis === "z" ? lane.dir : 0;
      c.vx = damp(c.vx, fx * c.cruise, AI_RECOVER, DT);
      c.vz = damp(c.vz, fz * c.cruise, AI_RECOVER, DT);
      if (lane.axis === "x") {
        c.vz += (lane.fixed - c.z) * LANE_CORRECT * DT;
      } else {
        c.vx += (lane.fixed - c.x) * LANE_CORRECT * DT;
      }
      c.x += c.vx * DT;
      c.z += c.vz * DT;
      if (c.x > city.half + 10) c.x = -city.half - 10;
      if (c.x < -city.half - 10) c.x = city.half + 10;
      if (c.z > city.half + 10) c.z = -city.half - 10;
      if (c.z < -city.half - 10) c.z = city.half + 10;
      if (Math.hypot(c.vx, c.vz) > 0.5) {
        c.heading = angleLerpLocal(c.heading, Math.atan2(-c.vz, c.vx), clamp(6 * DT, 0, 1));
      }
    } else if (c.role === "police") {
      const dx = player.x - c.x;
      const dz = player.z - c.z;
      const dist = Math.hypot(dx, dz);
      if (dist > POLICE_LEASH) {
        const ang = Math.atan2(dz, dx) + Math.PI;
        const tx = clamp(player.x + Math.cos(ang) * POLICE_SPAWN_DIST, -bBound, bBound);
        const tz = clamp(player.z + Math.sin(ang) * POLICE_SPAWN_DIST, -bBound, bBound);
        const res = city.grid.resolve(tx, tz, CAR_RADIUS);
        c.x = res.x;
        c.z = res.z;
        c.vx = 0;
        c.vz = 0;
      }
      const lt = leadTime(dist, POLICE_SPEED, Math.hypot(player.vx, player.vz), POLICE_LEAD);
      const aimX = player.x + player.vx * lt;
      const aimZ = player.z + player.vz * lt;
      let desX = aimX - c.x;
      let desZ = aimZ - c.z;
      const dLen = Math.hypot(desX, desZ) || 1;
      desX = desX / dLen * POLICE_PURSUE_W;
      desZ = desZ / dLen * POLICE_PURSUE_W;
      for (let j = 1; j < s.cars.length; j++) {
        if (j === i || s.cars[j].role !== "police") continue;
        const ox = c.x - s.cars[j].x;
        const oz = c.z - s.cars[j].z;
        const od = Math.hypot(ox, oz);
        if (od > 1e-4 && od < POLICE_SEP_RADIUS) {
          const w = (POLICE_SEP_RADIUS - od) / POLICE_SEP_RADIUS * POLICE_SEP_W;
          desX += ox / od * w;
          desZ += oz / od * w;
        }
      }
      const fx = Math.cos(c.heading);
      const fz = -Math.sin(c.heading);
      const feelX = c.x + fx * POLICE_FEELER;
      const feelZ = c.z + fz * POLICE_FEELER;
      const resolvedFeel = city.grid.resolve(feelX, feelZ, CAR_RADIUS);
      const pushX = resolvedFeel.x - feelX;
      const pushZ = resolvedFeel.z - feelZ;
      const pushLen = Math.hypot(pushX, pushZ);
      if (pushLen > 0.05) {
        desX += pushX / pushLen * POLICE_AVOID_W;
        desZ += pushZ / pushLen * POLICE_AVOID_W;
      }
      const desLen = Math.hypot(desX, desZ) || 1;
      const targetHeading = Math.atan2(-(desZ / desLen), desX / desLen);
      const targetSpeed = pursuitSpeed(dist, POLICE_SPEED, POLICE_MAX_SPEED, POLICE_RUBBERBAND);
      c.heading = angleLerpLocal(c.heading, targetHeading, clamp(4.5 * DT, 0, 1));
      c.vx = damp(c.vx, Math.cos(c.heading) * targetSpeed, POLICE_ACCEL * 0.25, DT);
      c.vz = damp(c.vz, -Math.sin(c.heading) * targetSpeed, POLICE_ACCEL * 0.25, DT);
      c.x += c.vx * DT;
      c.z += c.vz * DT;
    }
  }
  for (let i = 0; i < s.cars.length; i++) {
    const c = s.cars[i];
    const origX = c.x;
    const origZ = c.z;
    const fixed = city.grid.resolve(c.x, c.z, CAR_RADIUS);
    const dx = fixed.x - origX;
    const dz = fixed.z - origZ;
    const pen = Math.hypot(dx, dz);
    if (pen > 1e-5) {
      const nx = dx / pen;
      const nz = dz / pen;
      const vn = c.vx * nx + c.vz * nz;
      c.x = fixed.x;
      c.z = fixed.z;
      if (vn < 0) {
        const impactSpeed = -vn;
        c.vx -= 1.2 * vn * nx;
        c.vz -= 1.2 * vn * nz;
        if (i === 0 && !s.wasted && !s.busted) {
          const dmg = crashDamage(impactSpeed);
          if (dmg > 0 && s.buildingImpactCooldown === 0) {
            c.health = Math.max(0, c.health - dmg);
            s.crashes += 1;
            s.buildingCrashes += 1;
            s.buildingImpactCooldown = 12;
          }
        }
      }
    }
    if (c.x < -bBound) {
      c.x = -bBound;
      if (c.vx < 0) c.vx = -c.vx * 0.2;
    }
    if (c.x > bBound) {
      c.x = bBound;
      if (c.vx > 0) c.vx = -c.vx * 0.2;
    }
    if (c.z < -bBound) {
      c.z = -bBound;
      if (c.vz < 0) c.vz = -c.vz * 0.2;
    }
    if (c.z > bBound) {
      c.z = bBound;
      if (c.vz > 0) c.vz = -c.vz * 0.2;
    }
  }
  for (let i = 0; i < s.cars.length; i++) {
    for (let j = i + 1; j < s.cars.length; j++) {
      const a = s.cars[i];
      const b = s.cars[j];
      const ov = circleOverlap(a.x, a.z, b.x, b.z, CAR_RADIUS * 2);
      if (!ov) continue;
      const invA = 1 / a.mass;
      const invB = 1 / b.mass;
      const invSum = invA + invB;
      a.x += ov.nx * ov.depth * (invA / invSum);
      a.z += ov.nz * ov.depth * (invA / invSum);
      b.x -= ov.nx * ov.depth * (invB / invSum);
      b.z -= ov.nz * ov.depth * (invB / invSum);
      const vn = (a.vx - b.vx) * ov.nx + (a.vz - b.vz) * ov.nz;
      if (vn < 0) {
        const jImp = resolveCarImpulse(vn, a.mass, b.mass, RESTITUTION);
        a.vx += jImp * ov.nx * invA;
        a.vz += jImp * ov.nz * invA;
        b.vx -= jImp * ov.nx * invB;
        b.vz -= jImp * ov.nz * invB;
        if (i === 0 && !s.wasted && !s.busted) {
          const dmg = crashDamage(-vn);
          if (dmg > 0 && s.carImpactCooldown === 0) {
            a.health = Math.max(0, a.health - dmg);
            s.crashes += 1;
            s.carCrashes += 1;
            s.carImpactCooldown = 12;
          }
        }
      }
    }
  }
  if (player.health <= 0 && !s.wasted) {
    s.wasted = true;
  }
  const speed = speedOf(player);
  if (!s.wasted && !s.busted) {
    const stepDist = Math.hypot(player.x - prevX, player.z - prevZ);
    s.distance += stepDist;
    if (speed > s.maxSpeed) s.maxSpeed = speed;
    const lat = Math.abs(lateralSpeedOf(player));
    if (speed > 12 && lat > 4) {
      s.driftScore += lat * DT * 2;
      s.driftTicks += 1;
    }
    const cp = checkpoints[s.checkpointIdx % checkpoints.length];
    if (Math.hypot(player.x - cp.x, player.z - cp.z) <= CHECKPOINT_RADIUS) {
      s.objectivesCompleted += 1;
      s.checkpointIdx = (s.checkpointIdx + 1) % checkpoints.length;
    }
  }
  let seen = false;
  let nearestPolice = Infinity;
  for (let i = 1; i < s.cars.length; i++) {
    const c = s.cars[i];
    if (c.role !== "police") continue;
    const d = Math.hypot(player.x - c.x, player.z - c.z);
    if (d < nearestPolice) nearestPolice = d;
    if (!seen && d <= POLICE_SIGHT) {
      if (!segmentBlocked(c.x, c.z, player.x, player.z, city.colliders)) {
        seen = true;
      }
    }
  }
  if (seen) {
    s.policeSeenTicks += 1;
  } else if (!s.wasted && !s.busted) {
    s.evasionTicks += 1;
  }
  if (!s.wasted && !s.busted) {
    const pinned = nearestPolice < BUST_RADIUS && speed < BUST_SPEED;
    s.bustFill = pinned ? s.bustFill + DT : Math.max(0, s.bustFill - 2 * DT);
    if (s.bustFill >= BUST_FILL_TIME) {
      s.busted = true;
    }
  }
  s.score = computeScore(s);
}
function getActiveCheckpoint(world, s) {
  return world.checkpoints[s.checkpointIdx % world.checkpoints.length];
}
function getNearestPoliceDist(s) {
  const p = s.cars[0];
  let best = Infinity;
  for (let i = 1; i < s.cars.length; i++) {
    if (s.cars[i].role !== "police") continue;
    const d = Math.hypot(p.x - s.cars[i].x, p.z - s.cars[i].z);
    if (d < best) best = d;
  }
  return best;
}
function stateSummary(s) {
  const p = s.cars[0];
  return {
    tick: s.tick,
    score: Number(s.score.toFixed(4)),
    distance: Number(s.distance.toFixed(4)),
    objectives_completed: s.objectivesCompleted,
    crashes: s.crashes,
    building_crashes: s.buildingCrashes,
    car_crashes: s.carCrashes,
    health: Number(p.health.toFixed(4)),
    wasted: s.wasted,
    busted: s.busted,
    max_speed: Number(s.maxSpeed.toFixed(4)),
    drift_score: Number(s.driftScore.toFixed(4)),
    drift_ticks: s.driftTicks,
    evasion_ticks: s.evasionTicks,
    police_seen_ticks: s.policeSeenTicks,
    player_x: Number(p.x.toFixed(6)),
    player_z: Number(p.z.toFixed(6)),
    player_heading: Number(p.heading.toFixed(6)),
    player_vx: Number(p.vx.toFixed(6)),
    player_vz: Number(p.vz.toFixed(6))
  };
}
export {
  ACTION_MAP,
  ACTION_TOKENS,
  AI_RECOVER,
  BUST_FILL_TIME,
  BUST_RADIUS,
  BUST_SPEED,
  CAR_RADIUS,
  CHECKPOINT_RADIUS,
  DT,
  HORIZON_TICKS,
  LANE_CORRECT,
  MIN_CHECKPOINT_DIST,
  NUM_CHECKPOINTS,
  NUM_POLICE,
  NUM_TRAFFIC,
  POLICE_ACCEL,
  POLICE_AVOID_W,
  POLICE_FEELER,
  POLICE_LEAD,
  POLICE_LEASH,
  POLICE_MAX_SPEED,
  POLICE_PURSUE_W,
  POLICE_RUBBERBAND,
  POLICE_SEP_RADIUS,
  POLICE_SEP_W,
  POLICE_SIGHT,
  POLICE_SPAWN_DIST,
  POLICE_SPEED,
  RESTITUTION,
  TICK_RATE_HZ,
  cloneState,
  createInitialState,
  getActiveCheckpoint,
  getNearestPoliceDist,
  getSimWorld,
  stateSummary,
  stepSim
};
