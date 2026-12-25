import fs from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);

function buildAPSP(m) {
  const W = m.width, H = m.height, N = W * H;
  const dist = new Int16Array(N * N).fill(-1);
  const dirs = [[0, -1], [-1, 0], [0, 1], [1, 0]];
  const walkable = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (m.isPacmanWalkable(x, y)) walkable.push(y * W + x);
    }
  }
  const q = new Int32Array(N);
  for (const src of walkable) {
    const off = src * N;
    dist[off + src] = 0;
    let h = 0, t = 0;
    q[t++] = src;
    while (h < t) {
      const cur = q[h++];
      const cx = cur % W, cy = (cur - cx) / W;
      const nd = dist[off + cur] + 1;
      for (let i = 0; i < 4; i++) {
        const nx = cx + dirs[i][0], ny = cy + dirs[i][1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        if (!m.isPacmanWalkable(nx, ny)) continue;
        const ni = ny * W + nx;
        if (dist[off + ni] === -1) {
          dist[off + ni] = nd;
          q[t++] = ni;
        }
      }
    }
  }
  return { W, H, N, dist, d: (a, b) => dist[a * N + b] };
}

function mulberry32(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function saTour(m, apsp, seed, iters) {
  const rng = mulberry32(seed);
  const start = m.pacmanSpawn.y * apsp.W + m.pacmanSpawn.x;
  const nodes = [];
  for (const p of m.initialPellets) nodes.push(p.y * apsp.W + p.x);
  for (const p of m.initialPowerPellets) nodes.push(p.y * apsp.W + p.x);

  const rem = new Set(nodes);
  const tour = [];
  let cur = start;
  while (rem.size > 0) {
    let bestD = 1e9, ties = [];
    for (const u of rem) {
      const dd = apsp.d(cur, u);
      if (dd < bestD) { bestD = dd; ties = [u]; }
      else if (dd === bestD) ties.push(u);
    }
    const pick = ties[Math.floor(rng() * ties.length)];
    tour.push(pick);
    rem.delete(pick);
    cur = pick;
  }

  const M = tour.length;
  const lenOf = (arr) => {
    let s = apsp.d(start, arr[0]);
    for (let i = 0; i < M - 1; i++) s += apsp.d(arr[i], arr[i + 1]);
    return s;
  };
  let curLen = lenOf(tour);
  let bestLen = curLen;
  let bestTour = tour.slice();

  // Multi-reheat SA with 2-opt, relocate, and segment-Or-opt (len 2..8)
  for (let pass = 0; pass < 3; pass++) {
    const startTemp = pass === 0 ? 2.5 : pass === 1 ? 1.2 : 0.6;
    const pIters = Math.floor(iters / 3);
    for (let it = 0; it < pIters; it++) {
      const temp = startTemp * Math.pow(0.01 / startTemp, it / pIters);
      const r = rng();
      if (r < 0.55) {
        let i = Math.floor(rng() * M), j = Math.floor(rng() * M);
        if (i > j) { const tmp = i; i = j; j = tmp; }
        if (i === j) continue;
        const before = (i === 0 ? apsp.d(start, tour[i]) : apsp.d(tour[i - 1], tour[i])) + (j === M - 1 ? 0 : apsp.d(tour[j], tour[j + 1]));
        const after = (i === 0 ? apsp.d(start, tour[j]) : apsp.d(tour[i - 1], tour[j])) + (j === M - 1 ? 0 : apsp.d(tour[i], tour[j + 1]));
        const delta = after - before;
        if (delta <= 0 || rng() < Math.exp(-delta / temp)) {
          let l = i, ri = j;
          while (l < ri) { const tmp = tour[l]; tour[l] = tour[ri]; tour[ri] = tmp; l++; ri--; }
          curLen += delta;
          if (curLen < bestLen) { bestLen = curLen; bestTour = tour.slice(); }
        }
      } else {
        // Segment Or-opt of length k in [1..8]
        const k = 1 + Math.floor(rng() * (r < 0.8 ? 1 : 8));
        const i = Math.floor(rng() * (M - k + 1));
        const j = Math.floor(rng() * (M - k + 1));
        if (i === j) continue;
        const prevI = i === 0 ? start : tour[i - 1];
        const nextI = i + k >= M ? -1 : tour[i + k];
        const segFirst = tour[i], segLast = tour[i + k - 1];
        const remDelta = (nextI === -1 ? 0 : apsp.d(prevI, nextI)) - apsp.d(prevI, segFirst) - (nextI === -1 ? 0 : apsp.d(segLast, nextI));
        const seg = tour.splice(i, k);
        const nj = j > i ? Math.min(j - k, tour.length) : j;
        if (nj < 0) { tour.splice(i, 0, ...seg); continue; }
        const prevJ = nj === 0 ? start : tour[nj - 1];
        const nextJ = nj >= tour.length ? -1 : tour[nj];
        const insDelta = apsp.d(prevJ, segFirst) + (nextJ === -1 ? 0 : apsp.d(segLast, nextJ)) - (nextJ === -1 ? 0 : apsp.d(prevJ, nextJ));
        const delta = remDelta + insDelta;
        if (delta <= 0 || rng() < Math.exp(-delta / temp)) {
          tour.splice(nj, 0, ...seg);
          curLen += delta;
          if (curLen < bestLen) { bestLen = curLen; bestTour = tour.slice(); }
        } else {
          tour.splice(i, 0, ...seg);
        }
      }
    }
    // Reset to best before reheat
    tour.splice(0, M, ...bestTour);
    curLen = bestLen;
  }
  return { len: bestLen, tour: bestTour };
}

if (!isMainThread) {
  const { workerIdx, runsPerWorker, iters } = workerData;
  const engine = require("/tmp/open-tas-jev-pacman-build/engine.js");
  const m = engine.defaultMaze();
  const apsp = buildAPSP(m);
  const out = [];
  for (let i = 0; i < runsPerWorker; i++) {
    out.push(saTour(m, apsp, 9001 + workerIdx * 7919 + i * 1009, iters));
  }
  parentPort.postMessage(out);
  process.exit(0);
}

async function main() {
  const workers = 16;
  const runsPerWorker = 4;
  const iters = 900000;
  const ps = [];
  for (let w = 0; w < workers; w++) {
    ps.push(new Promise((res, rej) => {
      const wk = new Worker(__filename, { workerData: { workerIdx: w, runsPerWorker, iters } });
      wk.on("message", res);
      wk.on("error", rej);
    }));
  }
  const all = (await Promise.all(ps)).flat();
  all.sort((a, b) => a.len - b.len);
  console.log("Top 16 tour lengths:", all.slice(0, 16).map(x => x.len).join(", "));
  console.log("BEST:", all[0].len, "tiles");
  // Save top 24 unique-length/order tours
  const engine = require("/tmp/open-tas-jev-pacman-build/engine.js");
  const m = engine.defaultMaze();
  const W = m.width;
  const mirrorTour = (tour) => tour.map(u => {
    const x = u % W, y = (u - x) / W;
    return y * W + (W - 1 - x);
  });
  const top = all.slice(0, 20);
  const withMirrors = [];
  for (const t of top) {
    withMirrors.push({ len: t.len, tour: t.tour, mirror: false });
  }
  // Keep top 20 original + note spawn is at x=13 (so mirror shifts to 14, only valid as guidance)
  fs.writeFileSync("/tmp/open-tas-jev-pacman-adapter/elite_tours.json", JSON.stringify(withMirrors));
  console.log("Saved 20 elite tours to elite_tours.json");
}
if (isMainThread) main();
