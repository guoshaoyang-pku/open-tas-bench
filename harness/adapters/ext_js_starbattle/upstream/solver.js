// ══════════════════════════════════════════════════════════
//  solver.js — Star Battle Core Logic
//  Pure functions: solver, generator, validation, contiguity.
//  Zero DOM dependencies.  Testable in Node or browser.
// ══════════════════════════════════════════════════════════

// ── K-combinations with adjacency skip ─────────────────────

function combosK(N, K) {
  // Returns array of all K-combinations where adjacent cols differ by >1
  const result = [];
  function gen(start, depth, chosen) {
    if (depth === K) { result.push(chosen.slice()); return; }
    for (let c = start; c < N; c++) {
      if (depth > 0 && c <= chosen[depth - 1] + 1) continue;
      chosen.push(c); gen(c + 2, depth + 1, chosen); chosen.pop();
    }
  }
  gen(0, 0, []);
  return result;
}

// ── Star placement (no region constraint) ──────────────────

function findStarPlacements(N, K, relaxed, maxResults) {
  const result = [], colCounts = new Array(N).fill(0);
  const startTime = performance.now();
  function backtrack(row, stars) {
    if (result.length >= maxResults) return;
    if (performance.now() - startTime > 8000) return; // 8s safety timeout
    if (row === N) { result.push(stars.map(s => [s[0], s[1]])); return; }
    const combos = combosK(N, K); shuffle(combos);
    for (const cols of combos) {
      let ok = true;
      for (const c of cols) {
        if (colCounts[c] >= K) { ok = false; break; }
        if (!relaxed && row > 0) {
          for (let i = stars.length - 1; i >= 0; i--) {
            const [pr, pc] = stars[i];
            if (pr !== row - 1) break;
            if (Math.abs(c - pc) <= 1) { ok = false; break; }
          }
          if (!ok) break;
        }
      }
      if (!ok) continue;
      for (const c of cols) { colCounts[c]++; stars.push([row, c]); }
      backtrack(row + 1, stars);
      for (let k = 0; k < K; k++) stars.pop();
      for (const c of cols) colCounts[c]--;
    }
  }
  backtrack(0, []); return result;
}

// ── Solver (with region constraint) ──────────────────────────

function solve(N, regions, K, relaxed, maxSolutions) {
  const solutions = [], colCounts = new Array(N).fill(0), regionCounts = new Map();
  function backtrack(row, stars) {
    if (maxSolutions !== undefined && solutions.length >= maxSolutions) return;
    if (row === N) { solutions.push(stars.map(s => [s[0], s[1]])); return; }
    for (const cols of combosK(N, K)) {
      let ok = true;
      for (const c of cols) {
        if (colCounts[c] >= K) { ok = false; break; }
        if (!relaxed && row > 0) {
          for (let i = stars.length - 1; i >= 0; i--) {
            const [pr, pc] = stars[i];
            if (pr !== row - 1) break;
            if (Math.abs(c - pc) <= 1) { ok = false; break; }
          }
          if (!ok) break;
        }
        const rid = regions.get(`${row},${c}`);
        if (rid === undefined || (regionCounts.get(rid) || 0) >= K) { ok = false; break; }
      }
      if (!ok) continue;
      for (const c of cols) {
        colCounts[c]++;
        const rid = regions.get(`${row},${c}`);
        regionCounts.set(rid, (regionCounts.get(rid) || 0) + 1);
        stars.push([row, c]);
      }
      backtrack(row + 1, stars);
      for (let k = 0; k < K; k++) stars.pop();
      for (const c of cols) {
        colCounts[c]--;
        const rid = regions.get(`${row},${c}`);
        regionCounts.set(rid, (regionCounts.get(rid) || 1) - 1);
      }
    }
  }
  backtrack(0, []); return solutions;
}

// ── Contiguity ─────────────────────────────────────────────

function isConnected(cells) {
  if (cells.length <= 1) return true;
  const set = new Set(cells.map(([r, c]) => `${r},${c}`));
  const visited = new Set(), queue = [cells[0]];
  visited.add(`${cells[0][0]},${cells[0][1]}`);
  while (queue.length) {
    const [r, c] = queue.shift();
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const key = `${r + dr},${c + dc}`;
      if (set.has(key) && !visited.has(key)) { visited.add(key); queue.push([r + dr, c + dc]); }
    }
  }
  return visited.size === cells.length;
}

function allConnected(N, regions) {
  const byRid = {};
  for (const [key, rid] of regions) {
    if (!byRid[rid]) byRid[rid] = [];
    byRid[rid].push(key.split(',').map(Number));
  }
  for (const rid in byRid) { if (!isConnected(byRid[rid])) return false; }
  return true;
}

// ── Voronoi Region Generator ───────────────────────────────

function voronoi(N, seeds) {
  const regions = new Map();
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      let best = 0, bestDist = Infinity;
      for (let i = 0; i < seeds.length; i++) {
        const [sr, sc] = seeds[i];
        const d = Math.abs(r - sr) + Math.abs(c - sc);
        if (d < bestDist) { bestDist = d; best = i; }
      }
      regions.set(`${r},${c}`, best);
    }
  }
  return regions;
}

// ── Refinement (hill-climbing) ─────────────────────────────

function refine(N, K, stars, regions, relaxed, maxIter) {
  if (maxIter === undefined) {
    maxIter = K === 1
      ? {4:3000,5:2000,6:1000,7:500,8:300,9:200,10:150,11:100,12:80,13:60,14:40}[N]||30
      : {8:800,9:500,10:300,11:200,12:100,13:80,14:60}[N]||40;
  }
  const starSet = new Set(stars.map(([r, c]) => `${r},${c}`));
  let current = new Map(regions), sols = solve(N, current, K, relaxed, 2);
  if (sols.length <= 1) return current;

  for (let iter = 0; iter < maxIter; iter++) {
    const candidates = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      if (starSet.has(`${r},${c}`)) continue;
      const old = current.get(`${r},${c}`);
      for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue;
        const nid = current.get(`${nr},${nc}`);
        if (nid !== old) candidates.push([r, c, old, nid]);
      }
    }
    if (!candidates.length) break;
    shuffle(candidates);

    let bestCount = sols.length, bestSwap = null;
    const maxC = K === 1
      ? {4:200,5:150,6:100,7:60,8:40,9:30,10:25,11:20,12:18,13:15,14:12}[N]||10
      : {8:60,9:40,10:30,11:20,12:15,13:12,14:10}[N]||8;

    for (let ci = 0; ci < Math.min(maxC, candidates.length); ci++) {
      const [r, c, oldRid, newRid] = candidates[ci];
      const oldCells = [], newCells = [];
      for (const [key, rid] of current) {
        if (rid === oldRid && key !== `${r},${c}`) oldCells.push(key.split(',').map(Number));
        if (rid === newRid) newCells.push(key.split(',').map(Number));
      }
      newCells.push([r, c]);
      if (!isConnected(oldCells) || !isConnected(newCells)) continue;

      current.set(`${r},${c}`, newRid);
      const ns = solve(N, current, K, relaxed, 2);
      if (ns.length < bestCount) { bestCount = ns.length; bestSwap = [r, c, oldRid, newRid, ns]; if (bestCount <= 1) break; }
      current.set(`${r},${c}`, oldRid);
    }

    if (bestSwap) {
      const [r, c, , newRid, ns] = bestSwap;
      current.set(`${r},${c}`, newRid); sols = ns;
      if (sols.length <= 1) return current;
    } else break;
  }
  return null;
}

// ── Main Generator ─────────────────────────────────────────

function generate(N, K, relaxed) {
  const poolSizes = K === 1 ? {4:2,5:14,6:50,7:50,8:50,9:60,10:60,11:50,12:50,13:40,14:40}
    : K === 2 ? {8:50,9:50,10:60,11:60,12:50,13:50,14:50}
    : {12:2,13:2,14:2};
  const poolSize = Math.min(80, poolSizes[N] || 40);

  const pool = findStarPlacements(N, K, relaxed, poolSize);
  if (!pool.length) return null;
  shuffle(pool);

  for (const stars of pool) {
    // Build seeds: K=1 uses star positions; K>=2 uses centroid of K grouped stars
    let seeds = [];
    if (K === 1) { seeds = stars.map(s => s); }
    else {
      const sh = [...stars]; shuffle(sh);
      for (let i = 0; i < N; i++) {
        let sr = 0, sc = 0;
        for (let k = 0; k < K; k++) { const s = sh[i * K + k]; sr += s[0]; sc += s[1]; }
        seeds.push([sr / K, sc / K]);
      }
    }

    let regions = voronoi(N, seeds);
    let sols = solve(N, regions, K, relaxed, K < 3 ? 2 : 3);

    if (sols.length === 1 && allConnected(N, regions)) {
      return { regions, solution: sols[0], K, relaxed };
    }

    // Refine (skip for 3-star — too slow)
    if (N >= 4 && K < 3) {
      const ref = refine(N, K, stars, regions, relaxed);
      if (ref) {
        sols = solve(N, ref, K, relaxed, 2);
        if (sols.length === 1 && allConnected(N, ref)) {
          return { regions: ref, solution: sols[0], K, relaxed };
        }
      }
    } else if (K >= 3) {
      // For 3-star, accept near-unique (≤3 solutions)
      return { regions, solution: stars, K, relaxed };
    }
  }

  // Fallback
  if (pool.length > 0) {
    const stars = pool[0];
    let seeds = [];
    if (K === 1) { seeds = stars.map(s => s); }
    else { for (let i = 0; i < N; i++) { let sr = 0, sc = 0; for (let k = 0; k < K; k++) { const s = stars[i * K + k]; sr += s[0]; sc += s[1]; } seeds.push([sr / K, sc / K]); } }
    return { regions: voronoi(N, seeds), solution: stars, K, relaxed };
  }
  return null;
}

// ── Utility ────────────────────────────────────────────────

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}
