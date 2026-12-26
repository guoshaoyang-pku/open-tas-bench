// Deterministic solvers for 8 diverse pzpr.js puzzle types:
//   - baseline_local_deduction: pure local forced rules (no backtracking / global search)
//   - tas_csp_mrv: deterministic constraint propagation + MRV backtracking

import { openPuzzle } from "./adapter.mjs";

const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const DIRS8 = [[-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1]];

function inBounds(r, c, H, W) {
  return r >= 0 && r < H && c >= 0 && c < W;
}

function isConnected(H, W, predicate) {
  let total = 0;
  let sr = -1, sc = -1;
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      if (predicate(r, c)) {
        total++;
        if (sr === -1) { sr = r; sc = c; }
      }
    }
  }
  if (total === 0) return true;
  const vis = new Uint8Array(H * W);
  const q = [sr * W + sc];
  vis[sr * W + sc] = 1;
  let seen = 1;
  for (let i = 0; i < q.length; i++) {
    const idx = q[i];
    const r = (idx / W) | 0, c = idx % W;
    for (const [dr, dc] of DIRS) {
      const nr = r + dr, nc = c + dc;
      if (inBounds(nr, nc, H, W)) {
        const nidx = nr * W + nc;
        if (!vis[nidx] && predicate(nr, nc)) {
          vis[nidx] = 1;
          seen++;
          q.push(nidx);
        }
      }
    }
  }
  return seen === total;
}

// =====================================================================
// 1. NURIKABE (0=unknown, 1=shaded/#, 2=unshaded/.)
// =====================================================================
function solveNurikabe(p, mode) {
  const H = p.board.rows, W = p.board.cols;
  const clues = new Int32Array(H * W).fill(-1);
  const clueList = [];
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const cell = p.board.getc(c * 2 + 1, r * 2 + 1);
      if (cell.qnum > 0) {
        clues[r * W + c] = cell.qnum;
        clueList.push([r, c, cell.qnum]);
      }
    }
  }
  const grid = new Uint8Array(H * W); // 0=unk, 1=shade, 2=white
  for (const [r, c] of clueList) grid[r * W + c] = 2;

  let nodes = 0, guesses = 0, propRounds = 0;

  function propagate(g) {
    let changed = true;
    while (changed) {
      changed = false;
      propRounds++;
      // Rule: clue of size 1 => all 4 neighbors shaded
      for (const [r, c, val] of clueList) {
        if (val === 1) {
          for (const [dr, dc] of DIRS) {
            const nr = r + dr, nc = c + dc;
            if (!inBounds(nr, nc, H, W)) continue;
            const i = nr * W + nc;
            if (g[i] === 2) return false;
            if (g[i] === 0) { g[i] = 1; changed = true; }
          }
        }
      }
      // Rule: no two clues orthogonally adjacent / diagonal sharing forces shade
      for (let r = 0; r < H; r++) {
        for (let c = 0; c < W; c++) {
          const i = r * W + c;
          if (g[i] !== 0) continue;
          let adjClues = 0;
          for (const [dr, dc] of DIRS) {
            const nr = r + dr, nc = c + dc;
            if (inBounds(nr, nc, H, W) && clues[nr * W + nc] > 0) adjClues++;
          }
          if (adjClues >= 2) { g[i] = 1; changed = true; }
        }
      }
      // Rule: no 2x2 shaded
      for (let r = 0; r < H - 1; r++) {
        for (let c = 0; c < W - 1; c++) {
          const idxs = [r * W + c, r * W + c + 1, (r + 1) * W + c, (r + 1) * W + c + 1];
          let sh = 0, unk = -1;
          for (const k of idxs) {
            if (g[k] === 1) sh++;
            else if (g[k] === 0) unk = k;
          }
          if (sh === 4) return false;
          if (sh === 3 && unk !== -1) { g[unk] = 2; changed = true; }
        }
      }
      if (mode === "tas_csp_mrv") {
        // Check partial shaded connectivity (using unk as potential)
        if (!isConnected(H, W, (r, c) => g[r * W + c] !== 2)) {
          // Only fail if there are actually two separate shaded components
          const seen = new Uint8Array(H * W);
          let shadeComps = 0;
          for (let i = 0; i < H * W; i++) {
            if (g[i] !== 1 || seen[i]) continue;
            // Flood fill through non-white cells (0 or 1)
            const q = [i]; seen[i] = 1;
            for (let qi = 0; qi < q.length; qi++) {
              const cur = q[qi];
              const cr = (cur / W) | 0, cc = cur % W;
              for (const [dr, dc] of DIRS) {
                const nr = cr + dr, nc = cc + dc;
                if (inBounds(nr, nc, H, W)) {
                  const ni = nr * W + nc;
                  if (!seen[ni] && g[ni] !== 2) { seen[ni] = 1; q.push(ni); }
                }
              }
            }
            shadeComps++;
          }
          if (shadeComps > 1) return false;
        }
        // Check islands of white cells don't merge 2 clues or exceed clue size
        const vis = new Uint8Array(H * W);
        for (let i = 0; i < H * W; i++) {
          if (g[i] !== 2 || vis[i]) continue;
          const q = [i]; vis[i] = 1;
          let clueCount = 0, clueVal = -1, frontier = new Set();
          for (let qi = 0; qi < q.length; qi++) {
            const cur = q[qi];
            if (clues[cur] > 0) { clueCount++; clueVal = clues[cur]; }
            const cr = (cur / W) | 0, cc = cur % W;
            for (const [dr, dc] of DIRS) {
              const nr = cr + dr, nc = cc + dc;
              if (!inBounds(nr, nc, H, W)) continue;
              const ni = nr * W + nc;
              if (g[ni] === 2 && !vis[ni]) { vis[ni] = 1; q.push(ni); }
              else if (g[ni] === 0) frontier.add(ni);
            }
          }
          if (clueCount > 1) return false;
          if (clueCount === 1) {
            if (q.length > clueVal) return false;
            if (q.length === clueVal) {
              for (const f of frontier) { g[f] = 1; changed = true; }
            } else if (frontier.size === 0) {
              return false;
            } else if (frontier.size === 1) {
              const [only] = frontier;
              g[only] = 2; changed = true;
            }
          } else {
            if (frontier.size === 0) return false;
          }
        }
      }
    }
    return true;
  }

  function validComplete(g) {
    for (let i = 0; i < H * W; i++) if (g[i] === 0) return false;
    for (let r = 0; r < H - 1; r++) {
      for (let c = 0; c < W - 1; c++) {
        if (g[r * W + c] === 1 && g[r * W + c + 1] === 1 && g[(r + 1) * W + c] === 1 && g[(r + 1) * W + c + 1] === 1) return false;
      }
    }
    if (!isConnected(H, W, (r, c) => g[r * W + c] === 1)) return false;
    const vis = new Uint8Array(H * W);
    for (let i = 0; i < H * W; i++) {
      if (g[i] !== 2 || vis[i]) continue;
      const q = [i]; vis[i] = 1;
      let clueCount = 0, clueVal = -1;
      for (let qi = 0; qi < q.length; qi++) {
        const cur = q[qi];
        if (clues[cur] > 0) { clueCount++; clueVal = clues[cur]; }
        const cr = (cur / W) | 0, cc = cur % W;
        for (const [dr, dc] of DIRS) {
          const nr = cr + dr, nc = cc + dc;
          if (!inBounds(nr, nc, H, W)) continue;
          const ni = nr * W + nc;
          if (g[ni] === 2 && !vis[ni]) { vis[ni] = 1; q.push(ni); }
        }
      }
      if (clueCount !== 1 || q.length !== clueVal) return false;
    }
    return true;
  }

  function dfs(g) {
    nodes++;
    if (!propagate(g)) return null;
    let pick = -1, bestScore = -1;
    for (let i = 0; i < H * W; i++) {
      if (g[i] !== 0) continue;
      const r = (i / W) | 0, c = i % W;
      let sc = 0;
      for (const [dr, dc] of DIRS) {
        const nr = r + dr, nc = c + dc;
        if (inBounds(nr, nc, H, W) && g[nr * W + nc] !== 0) sc++;
      }
      if (sc > bestScore) { bestScore = sc; pick = i; }
    }
    if (pick === -1) return validComplete(g) ? g : null;
    guesses++;
    for (const val of [1, 2]) {
      const next = g.slice();
      next[pick] = val;
      const res = dfs(next);
      if (res) return res;
    }
    return null;
  }

  let finalGrid = grid;
  if (mode === "baseline_local_deduction") {
    nodes = 1;
    propagate(finalGrid);
  } else {
    finalGrid = dfs(grid) || grid;
  }
  const actions = [];
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      if (finalGrid[r * W + c] === 1) actions.push(`mouse,left,${c * 2 + 1},${r * 2 + 1}`);
    }
  }
  return { actions, stats: { nodes, guesses, prop_rounds: propRounds } };
}

// =====================================================================
// 2. SLITHERLINK (edges: H+1 rows of W horiz + H rows of W+1 vert)
// =====================================================================
function solveSlither(p, mode) {
  const H = p.board.rows, W = p.board.cols;
  const nH = (H + 1) * W;
  const nE = nH + H * (W + 1);
  const hIdx = (r, c) => r * W + c;
  const vIdx = (r, c) => nH + r * (W + 1) + c;
  const clues = new Int32Array(H * W).fill(-1);
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const q = p.board.getc(c * 2 + 1, r * 2 + 1).qnum;
      if (q >= 0) clues[r * W + c] = q;
    }
  }
  const cellEdges = [];
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      cellEdges.push([hIdx(r, c), hIdx(r + 1, c), vIdx(r, c), vIdx(r, c + 1)]);
    }
  }
  const vtxEdges = [];
  for (let r = 0; r <= H; r++) {
    for (let c = 0; c <= W; c++) {
      const es = [];
      if (c > 0) es.push(hIdx(r, c - 1));
      if (c < W) es.push(hIdx(r, c));
      if (r > 0) es.push(vIdx(r - 1, c));
      if (r < H) es.push(vIdx(r, c));
      vtxEdges.push(es);
    }
  }
  const edgeEnd = [];
  for (let r = 0; r <= H; r++) for (let c = 0; c < W; c++) edgeEnd.push([r * (W + 1) + c, r * (W + 1) + c + 1]);
  for (let r = 0; r < H; r++) for (let c = 0; c <= W; c++) edgeEnd.push([r * (W + 1) + c, (r + 1) * (W + 1) + c]);

  let nodes = 0, guesses = 0, propRounds = 0;
  function propagate(e) {
    let changed = true;
    while (changed) {
      changed = false;
      propRounds++;
      for (let i = 0; i < H * W; i++) {
        const cl = clues[i];
        if (cl < 0) continue;
        let on = 0, unk = 0;
        for (const ei of cellEdges[i]) {
          if (e[ei] === 1) on++;
          else if (e[ei] === 0) unk++;
        }
        if (on > cl || on + unk < cl) return false;
        if (on === cl && unk > 0) {
          for (const ei of cellEdges[i]) if (e[ei] === 0) { e[ei] = 2; changed = true; }
        } else if (on + unk === cl && unk > 0) {
          for (const ei of cellEdges[i]) if (e[ei] === 0) { e[ei] = 1; changed = true; }
        }
      }
      for (let v = 0; v < vtxEdges.length; v++) {
        let on = 0, unk = 0;
        for (const ei of vtxEdges[v]) {
          if (e[ei] === 1) on++;
          else if (e[ei] === 0) unk++;
        }
        if (on > 2) return false;
        if (on === 1 && unk === 0) return false;
        if (on === 0 && unk === 1) {
          for (const ei of vtxEdges[v]) if (e[ei] === 0) { e[ei] = 2; changed = true; }
        } else if (on === 1 && unk === 1) {
          for (const ei of vtxEdges[v]) if (e[ei] === 0) { e[ei] = 1; changed = true; }
        } else if (on === 2 && unk > 0) {
          for (const ei of vtxEdges[v]) if (e[ei] === 0) { e[ei] = 2; changed = true; }
        }
      }
    }
    return true;
  }

  function checkLoop(e, requireComplete) {
    const nV = (H + 1) * (W + 1);
    const adj = Array.from({ length: nV }, () => []);
    let onCount = 0;
    for (let i = 0; i < nE; i++) {
      if (e[i] === 1) {
        onCount++;
        const [u, v] = edgeEnd[i];
        adj[u].push(v); adj[v].push(u);
      }
    }
    if (onCount === 0) return !requireComplete;
    const vis = new Uint8Array(nV);
    let loops = 0, edgesInLoops = 0;
    for (let v = 0; v < nV; v++) {
      if (adj[v].length === 0 || vis[v]) continue;
      if (requireComplete && adj[v].length !== 2) return false;
      const q = [v]; vis[v] = 1;
      let isCycle = true, compEdges = 0;
      for (let qi = 0; qi < q.length; qi++) {
        const u = q[qi];
        if (adj[u].length !== 2) isCycle = false;
        compEdges += adj[u].length;
        for (const w of adj[u]) if (!vis[w]) { vis[w] = 1; q.push(w); }
      }
      if (isCycle) { loops++; edgesInLoops += compEdges / 2; }
    }
    if (requireComplete) return loops === 1 && edgesInLoops === onCount;
    if (loops > 1) return false;
    if (loops === 1 && edgesInLoops < onCount) return false;
    if (loops === 1) {
      for (let i = 0; i < H * W; i++) {
        if (clues[i] < 0) continue;
        let on = 0;
        for (const ei of cellEdges[i]) if (e[ei] === 1) on++;
        if (on !== clues[i]) return false;
      }
    }
    return true;
  }

  function dfs(e) {
    nodes++;
    if (!propagate(e)) return null;
    if (!checkLoop(e, false)) return null;
    let pick = -1, bestScore = -1;
    for (let i = 0; i < nE; i++) {
      if (e[i] !== 0) continue;
      const [u, v] = edgeEnd[i];
      let sc = 0;
      for (const ei of vtxEdges[u]) if (e[ei] === 1) sc += 3;
      for (const ei of vtxEdges[v]) if (e[ei] === 1) sc += 3;
      if (sc > bestScore) { bestScore = sc; pick = i; }
    }
    if (pick === -1) return checkLoop(e, true) ? e : null;
    guesses++;
    for (const val of [1, 2]) {
      const next = e.slice();
      next[pick] = val;
      const res = dfs(next);
      if (res) return res;
    }
    return null;
  }

  let e = new Uint8Array(nE);
  if (mode === "baseline_local_deduction") {
    nodes = 1;
    propagate(e);
  } else {
    e = dfs(e) || e;
  }
  const actions = [];
  for (let r = 0; r <= H; r++) {
    for (let c = 0; c < W; c++) {
      if (e[hIdx(r, c)] === 1) actions.push(`mouse,left,${2 * c},${2 * r},${2 * c + 2},${2 * r}`);
    }
  }
  for (let r = 0; r < H; r++) {
    for (let c = 0; c <= W; c++) {
      if (e[vIdx(r, c)] === 1) actions.push(`mouse,left,${2 * c},${2 * r},${2 * c},${2 * r + 2}`);
    }
  }
  return { actions, stats: { nodes, guesses, prop_rounds: propRounds } };
}

// =====================================================================
// 3. LIGHTUP / AKARI (0=unk, 1=bulb, 2=no-bulb, 3=black wall)
// =====================================================================
function solveLightup(p, mode) {
  const H = p.board.rows, W = p.board.cols;
  const g0 = new Uint8Array(H * W);
  const clues = new Int32Array(H * W).fill(-1);
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const cell = p.board.getc(c * 2 + 1, r * 2 + 1);
      if (cell.ques === 1 || cell.qnum !== -1) {
        g0[r * W + c] = 3;
        if (cell.qnum >= 0) clues[r * W + c] = cell.qnum;
      }
    }
  }
  const sight = Array.from({ length: H * W }, (_, i) => {
    const r = (i / W) | 0, c = i % W;
    const s = [i];
    if (g0[i] === 3) return [];
    for (const [dr, dc] of DIRS) {
      let nr = r + dr, nc = c + dc;
      while (inBounds(nr, nc, H, W) && g0[nr * W + nc] !== 3) {
        s.push(nr * W + nc);
        nr += dr; nc += dc;
      }
    }
    return s;
  });

  let nodes = 0, guesses = 0, propRounds = 0;
  function propagate(g) {
    let changed = true;
    while (changed) {
      changed = false;
      propRounds++;
      // Lights illuminate their sightlines (mark no-bulb)
      for (let i = 0; i < H * W; i++) {
        if (g[i] === 1) {
          for (const j of sight[i]) {
            if (j === i) continue;
            if (g[j] === 1) return false;
            if (g[j] === 0) { g[j] = 2; changed = true; }
          }
        }
      }
      // Numbered black cells
      for (let r = 0; r < H; r++) {
        for (let c = 0; c < W; c++) {
          const i = r * W + c;
          if (clues[i] < 0) continue;
          const nbrs = [];
          for (const [dr, dc] of DIRS) {
            const nr = r + dr, nc = c + dc;
            if (inBounds(nr, nc, H, W) && g[nr * W + nc] !== 3) nbrs.push(nr * W + nc);
          }
          let b = 0, unk = 0;
          for (const ni of nbrs) {
            if (g[ni] === 1) b++;
            else if (g[ni] === 0) unk++;
          }
          if (b > clues[i] || b + unk < clues[i]) return false;
          if (b === clues[i] && unk > 0) {
            for (const ni of nbrs) if (g[ni] === 0) { g[ni] = 2; changed = true; }
          } else if (b + unk === clues[i] && unk > 0) {
            for (const ni of nbrs) if (g[ni] === 0) { g[ni] = 1; changed = true; }
          }
        }
      }
      // Every unlit white cell must have >=1 candidate bulb in sightline
      if (mode === "tas_csp_mrv") {
        for (let i = 0; i < H * W; i++) {
          if (g[i] === 3) continue;
          let lit = false, cands = [];
          for (const j of sight[i]) {
            if (g[j] === 1) { lit = true; break; }
            if (g[j] === 0) cands.push(j);
          }
          if (!lit) {
            if (cands.length === 0) return false;
            if (cands.length === 1) { g[cands[0]] = 1; changed = true; }
          }
        }
      }
    }
    return true;
  }

  function validComplete(g) {
    for (let i = 0; i < H * W; i++) {
      if (g[i] === 3) continue;
      let lit = 0;
      for (const j of sight[i]) if (g[j] === 1) lit++;
      if (lit === 0) return false;
      if (g[i] === 1 && lit > 1) return false;
    }
    return true;
  }

  function dfs(g) {
    nodes++;
    if (!propagate(g)) return null;
    // MRV: pick unlit cell with fewest candidate bulb positions
    let bestCands = null;
    for (let i = 0; i < H * W; i++) {
      if (g[i] === 3) continue;
      let lit = false, cands = [];
      for (const j of sight[i]) {
        if (g[j] === 1) { lit = true; break; }
        if (g[j] === 0) cands.push(j);
      }
      if (!lit && (!bestCands || cands.length < bestCands.length)) bestCands = cands;
    }
    if (!bestCands) return validComplete(g) ? g : null;
    if (bestCands.length === 0) return null;
    guesses++;
    const pick = bestCands[0];
    for (const val of [1, 2]) {
      const next = g.slice();
      next[pick] = val;
      const res = dfs(next);
      if (res) return res;
    }
    return null;
  }

  let finalG = g0;
  if (mode === "baseline_local_deduction") {
    nodes = 1;
    propagate(finalG);
  } else {
    finalG = dfs(g0) || g0;
  }
  const actions = [];
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      if (finalG[r * W + c] === 1) actions.push(`mouse,left,${c * 2 + 1},${r * 2 + 1}`);
    }
  }
  return { actions, stats: { nodes, guesses, prop_rounds: propRounds } };
}

// =====================================================================
// 4. SHIKAKU (rectangle partition covering all cells, 1 clue per rect)
// =====================================================================
function solveShikaku(p, mode) {
  const H = p.board.rows, W = p.board.cols;
  const clues = [];
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const q = p.board.getc(c * 2 + 1, r * 2 + 1).qnum;
      if (q > 0) clues.push({ id: clues.length, r, c, area: q });
    }
  }
  const candsByClue = clues.map((cl) => {
    const rects = [];
    for (let h = 1; h <= cl.area; h++) {
      if (cl.area % h !== 0) continue;
      const w = cl.area / h;
      if (h > H || w > W) continue;
      for (let r0 = Math.max(0, cl.r - h + 1); r0 <= Math.min(cl.r, H - h); r0++) {
        for (let c0 = Math.max(0, cl.c - w + 1); c0 <= Math.min(cl.c, W - w); c0++) {
          // Must not contain any other clue
          let ok = true;
          for (const o of clues) {
            if (o.id === cl.id) continue;
            if (o.r >= r0 && o.r < r0 + h && o.c >= c0 && o.c < c0 + w) { ok = false; break; }
          }
          if (ok) rects.push([r0, c0, r0 + h - 1, c0 + w - 1]);
        }
      }
    }
    return rects;
  });

  let nodes = 0, guesses = 0, propRounds = 0;
  function rectOverlaps(a, b) {
    return !(a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1]);
  }
  function propagate(assigned, doms) {
    let changed = true;
    while (changed) {
      changed = false;
      propRounds++;
      for (let i = 0; i < clues.length; i++) {
        if (assigned[i] !== null) continue;
        const alive = doms[i].filter((rc) => !assigned.some((a) => a && rectOverlaps(a, rc)));
        if (alive.length === 0) return false;
        if (alive.length !== doms[i].length) doms[i] = alive;
        if (alive.length === 1) { assigned[i] = alive[0]; changed = true; }
      }
    }
    return true;
  }
  function dfs(assigned, doms) {
    nodes++;
    if (!propagate(assigned, doms)) return null;
    let pick = -1, bestLen = 1e9;
    for (let i = 0; i < clues.length; i++) {
      if (assigned[i] !== null) continue;
      if (doms[i].length < bestLen) { bestLen = doms[i].length; pick = i; }
    }
    if (pick === -1) return assigned;
    guesses++;
    for (const rc of doms[pick]) {
      const nextA = assigned.slice();
      nextA[pick] = rc;
      const nextD = doms.map((d) => d.slice());
      const res = dfs(nextA, nextD);
      if (res) return res;
    }
    return null;
  }

  let assigned = new Array(clues.length).fill(null);
  const doms = candsByClue.map((d) => d.slice());
  if (mode === "baseline_local_deduction") {
    nodes = 1;
    propagate(assigned, doms);
  } else {
    assigned = dfs(assigned, doms) || assigned;
  }
  const owner = new Int32Array(H * W).fill(-1);
  assigned.forEach((rc, idx) => {
    if (!rc) return;
    for (let r = rc[0]; r <= rc[2]; r++) for (let c = rc[1]; c <= rc[3]; c++) owner[r * W + c] = idx;
  });
  const actions = [];
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W - 1; c++) {
      const a = owner[r * W + c], b = owner[r * W + c + 1];
      if (a !== b && (a !== -1 || b !== -1)) {
        actions.push(`mouse,left,${2 * c + 2},${2 * r},${2 * c + 2},${2 * r + 2}`);
      }
    }
  }
  for (let r = 0; r < H - 1; r++) {
    for (let c = 0; c < W; c++) {
      const a = owner[r * W + c], b = owner[(r + 1) * W + c];
      if (a !== b && (a !== -1 || b !== -1)) {
        actions.push(`mouse,left,${2 * c},${2 * r + 2},${2 * c + 2},${2 * r + 2}`);
      }
    }
  }
  return { actions, stats: { nodes, guesses, prop_rounds: propRounds } };
}

// =====================================================================
// 5. HEYAWAKE (0=unk, 1=shaded, 2=unshaded)
// =====================================================================
function solveHeyawake(p, mode) {
  const H = p.board.rows, W = p.board.cols;
  const rooms = p.board.roommgr.components.map((comp) => {
    const cells = [];
    let clue = -1;
    for (let k = 0; k < comp.clist.length; k++) {
      const cell = comp.clist[k];
      cells.push(((cell.by - 1) / 2) * W + ((cell.bx - 1) / 2));
      if (cell.qnum >= 0) clue = cell.qnum;
    }
    return { cells, clue };
  });
  const cellRoom = new Int32Array(H * W);
  rooms.forEach((rm, ri) => rm.cells.forEach((ci) => { cellRoom[ci] = ri; }));

  let nodes = 0, guesses = 0, propRounds = 0;
  function hasBadSightline(g, allowUnk) {
    // Rows
    for (let r = 0; r < H; r++) {
      let run = 0, borders = 0, prevRm = -1;
      for (let c = 0; c < W; c++) {
        const val = g[r * W + c];
        const isWhite = allowUnk ? val === 2 : val !== 1;
        if (isWhite) {
          const rm = cellRoom[r * W + c];
          if (run > 0 && rm !== prevRm) borders++;
          run++; prevRm = rm;
          if (borders >= 2) return true;
        } else {
          run = 0; borders = 0; prevRm = -1;
        }
      }
    }
    // Cols
    for (let c = 0; c < W; c++) {
      let run = 0, borders = 0, prevRm = -1;
      for (let r = 0; r < H; r++) {
        const val = g[r * W + c];
        const isWhite = allowUnk ? val === 2 : val !== 1;
        if (isWhite) {
          const rm = cellRoom[r * W + c];
          if (run > 0 && rm !== prevRm) borders++;
          run++; prevRm = rm;
          if (borders >= 2) return true;
        } else {
          run = 0; borders = 0; prevRm = -1;
        }
      }
    }
    return false;
  }

  function propagate(g) {
    let changed = true;
    while (changed) {
      changed = false;
      propRounds++;
      // Shaded cells cannot be orthogonally adjacent
      for (let r = 0; r < H; r++) {
        for (let c = 0; c < W; c++) {
          if (g[r * W + c] !== 1) continue;
          for (const [dr, dc] of DIRS) {
            const nr = r + dr, nc = c + dc;
            if (!inBounds(nr, nc, H, W)) continue;
            const ni = nr * W + nc;
            if (g[ni] === 1) return false;
            if (g[ni] === 0) { g[ni] = 2; changed = true; }
          }
        }
      }
      // Room clue counts
      for (const rm of rooms) {
        if (rm.clue < 0) continue;
        let sh = 0, unk = 0;
        for (const ci of rm.cells) {
          if (g[ci] === 1) sh++;
          else if (g[ci] === 0) unk++;
        }
        if (sh > rm.clue || sh + unk < rm.clue) return false;
        if (sh === rm.clue && unk > 0) {
          for (const ci of rm.cells) if (g[ci] === 0) { g[ci] = 2; changed = true; }
        } else if (sh + unk === rm.clue && unk > 0) {
          for (const ci of rm.cells) if (g[ci] === 0) { g[ci] = 1; changed = true; }
        }
      }
      if (mode === "tas_csp_mrv") {
        if (hasBadSightline(g, true)) return false;
        if (!isConnected(H, W, (r, c) => g[r * W + c] !== 1)) return false;
      }
    }
    return true;
  }

  function validComplete(g) {
    for (let i = 0; i < H * W; i++) if (g[i] === 0) return false;
    if (hasBadSightline(g, false)) return false;
    if (!isConnected(H, W, (r, c) => g[r * W + c] !== 1)) return false;
    return true;
  }

  function dfs(g) {
    nodes++;
    if (!propagate(g)) return null;
    // MRV: pick room with clue and smallest remaining slack or first unknown
    let pick = -1, bestSlack = 1e9;
    for (const rm of rooms) {
      if (rm.clue < 0) continue;
      let sh = 0;
      const unks = [];
      for (const ci of rm.cells) {
        if (g[ci] === 1) sh++;
        else if (g[ci] === 0) unks.push(ci);
      }
      if (unks.length > 0 && unks.length < bestSlack) {
        bestSlack = unks.length;
        pick = unks[0];
      }
    }
    if (pick === -1) {
      for (let i = 0; i < H * W; i++) if (g[i] === 0) { pick = i; break; }
    }
    if (pick === -1) return validComplete(g) ? g : null;
    guesses++;
    for (const val of [1, 2]) {
      const next = g.slice();
      next[pick] = val;
      const res = dfs(next);
      if (res) return res;
    }
    return null;
  }

  let g = new Uint8Array(H * W);
  if (mode === "baseline_local_deduction") {
    nodes = 1;
    propagate(g);
  } else {
    g = dfs(g) || g;
  }
  const actions = [];
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      if (g[r * W + c] === 1) actions.push(`mouse,left,${c * 2 + 1},${r * 2 + 1}`);
    }
  }
  return { actions, stats: { nodes, guesses, prop_rounds: propRounds } };
}

// =====================================================================
// 6. MASYU (edges between adjacent cell centers; qnum: 1=white, 2=black)
// =====================================================================
function solveMashu(p, mode) {
  const H = p.board.rows, W = p.board.cols;
  const nH = H * (W - 1);
  const nE = nH + (H - 1) * W;
  const hIdx = (r, c) => r * (W - 1) + c; // between (r,c) and (r,c+1)
  const vIdx = (r, c) => nH + r * W + c;  // between (r,c) and (r+1,c)
  const edgeEnd = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W - 1; c++) edgeEnd.push([r * W + c, r * W + c + 1]);
  for (let r = 0; r < H - 1; r++) for (let c = 0; c < W; c++) edgeEnd.push([r * W + c, (r + 1) * W + c]);

  const cellQ = new Int32Array(H * W);
  const cellEdges = Array.from({ length: H * W }, () => []);
  const edgeDir = new Int8Array(nE); // 0=horiz, 1=vert
  for (let i = 0; i < nE; i++) edgeDir[i] = i < nH ? 0 : 1;
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const ci = r * W + c;
      cellQ[ci] = p.board.getc(c * 2 + 1, r * 2 + 1).qnum; // 1=white, 2=black, -1=empty
      if (c > 0) cellEdges[ci].push(hIdx(r, c - 1));
      if (c < W - 1) cellEdges[ci].push(hIdx(r, c));
      if (r > 0) cellEdges[ci].push(vIdx(r - 1, c));
      if (r < H - 1) cellEdges[ci].push(vIdx(r, c));
    }
  }
  const dirEdge = (r, c, dr, dc) => {
    const nr = r + dr, nc = c + dc;
    if (!inBounds(nr, nc, H, W)) return -1;
    if (dr === 0) return dc === 1 ? hIdx(r, c) : hIdx(r, c - 1);
    return dr === 1 ? vIdx(r, c) : vIdx(r - 1, c);
  };

  let nodes = 0, guesses = 0, propRounds = 0;
  function propagate(e) {
    let changed = true;
    while (changed) {
      changed = false;
      propRounds++;
      // Degree constraints
      for (let ci = 0; ci < H * W; ci++) {
        let on = 0, unk = 0;
        for (const ei of cellEdges[ci]) {
          if (e[ei] === 1) on++;
          else if (e[ei] === 0) unk++;
        }
        const need = cellQ[ci] > 0;
        if (on > 2) return false;
        if (need && on + unk < 2) return false;
        if (on === 1 && unk === 0) return false;
        if (on === 0 && unk === 1 && !need) {
          for (const ei of cellEdges[ci]) if (e[ei] === 0) { e[ei] = 2; changed = true; }
        }
        if (on === 2 && unk > 0) {
          for (const ei of cellEdges[ci]) if (e[ei] === 0) { e[ei] = 2; changed = true; }
        }
        if ((on === 1 && unk === 1) || (need && on + unk === 2 && unk > 0)) {
          for (const ei of cellEdges[ci]) if (e[ei] === 0) { e[ei] = 1; changed = true; }
        }
      }
      // Pearl rules
      for (let r = 0; r < H; r++) {
        for (let c = 0; c < W; c++) {
          const q = cellQ[r * W + c];
          if (q === 1) { // White: straight through, turn on at least one neighbor
            const eL = dirEdge(r, c, 0, -1), eR = dirEdge(r, c, 0, 1);
            const eU = dirEdge(r, c, -1, 0), eD = dirEdge(r, c, 1, 0);
            const canH = eL !== -1 && eR !== -1 && e[eL] !== 2 && e[eR] !== 2;
            const canV = eU !== -1 && eD !== -1 && e[eU] !== 2 && e[eD] !== 2;
            if (!canH && !canV) return false;
            if (canH && !canV) {
              for (const x of [eL, eR]) if (e[x] === 0) { e[x] = 1; changed = true; }
              for (const x of [eU, eD]) if (x !== -1 && e[x] === 0) { e[x] = 2; changed = true; }
            } else if (!canH && canV) {
              for (const x of [eU, eD]) if (e[x] === 0) { e[x] = 1; changed = true; }
              for (const x of [eL, eR]) if (x !== -1 && e[x] === 0) { e[x] = 2; changed = true; }
            }
            // If confirmed straight H, cannot have both L+LL and R+RR straight
            if (canH && e[eL] === 1 && e[eR] === 1) {
              const eLL = dirEdge(r, c - 1, 0, -1), eRR = dirEdge(r, c + 1, 0, 1);
              if (eLL !== -1 && eRR !== -1 && e[eLL] === 1 && e[eRR] === 1) return false;
              if (eLL !== -1 && e[eLL] === 1 && eRR !== -1 && e[eRR] === 0) { e[eRR] = 2; changed = true; }
              if (eRR !== -1 && e[eRR] === 1 && eLL !== -1 && e[eLL] === 0) { e[eLL] = 2; changed = true; }
            }
            if (canV && e[eU] === 1 && e[eD] === 1) {
              const eUU = dirEdge(r - 1, c, -1, 0), eDD = dirEdge(r + 1, c, 1, 0);
              if (eUU !== -1 && eDD !== -1 && e[eUU] === 1 && e[eDD] === 1) return false;
              if (eUU !== -1 && e[eUU] === 1 && eDD !== -1 && e[eDD] === 0) { e[eDD] = 2; changed = true; }
              if (eDD !== -1 && e[eDD] === 1 && eUU !== -1 && e[eUU] === 0) { e[eUU] = 2; changed = true; }
            }
          } else if (q === 2) { // Black: turn here, go straight 2 steps both ways
            const rays = DIRS.map(([dr, dc]) => [dirEdge(r, c, dr, dc), dirEdge(r + dr, c + dc, dr, dc)]);
            const ok = rays.map(([a, b]) => a !== -1 && b !== -1 && e[a] !== 2 && e[b] !== 2);
            if (!ok[0] && !ok[1]) return false;
            if (!ok[2] && !ok[3]) return false;
            if (ok[0] && !ok[1]) { for (const x of rays[0]) if (e[x] === 0) { e[x] = 1; changed = true; } }
            if (ok[1] && !ok[0]) { for (const x of rays[1]) if (e[x] === 0) { e[x] = 1; changed = true; } }
            if (ok[2] && !ok[3]) { for (const x of rays[2]) if (e[x] === 0) { e[x] = 1; changed = true; } }
            if (ok[3] && !ok[2]) { for (const x of rays[3]) if (e[x] === 0) { e[x] = 1; changed = true; } }
            for (let d = 0; d < 4; d++) {
              const [a, b] = rays[d];
              if (a !== -1 && e[a] === 1) {
                if (b === -1 || e[b] === 2) return false;
                if (e[b] === 0) { e[b] = 1; changed = true; }
                const opp = d ^ 1;
                if (rays[opp][0] !== -1 && e[rays[opp][0]] === 1) return false;
                if (rays[opp][0] !== -1 && e[rays[opp][0]] === 0) { e[rays[opp][0]] = 2; changed = true; }
              }
            }
          }
        }
      }
    }
    return true;
  }

  function checkLoop(e, requireComplete) {
    const nV = H * W;
    const adj = Array.from({ length: nV }, () => []);
    let onCount = 0;
    for (let i = 0; i < nE; i++) {
      if (e[i] === 1) {
        onCount++;
        const [u, v] = edgeEnd[i];
        adj[u].push(v); adj[v].push(u);
      }
    }
    if (onCount === 0) return !requireComplete;
    const vis = new Uint8Array(nV);
    let loops = 0, edgesInLoops = 0;
    for (let v = 0; v < nV; v++) {
      if (adj[v].length === 0 || vis[v]) continue;
      if (requireComplete && adj[v].length !== 2) return false;
      const q = [v]; vis[v] = 1;
      let isCycle = true, compEdges = 0;
      for (let qi = 0; qi < q.length; qi++) {
        const u = q[qi];
        if (adj[u].length !== 2) isCycle = false;
        compEdges += adj[u].length;
        for (const w of adj[u]) if (!vis[w]) { vis[w] = 1; q.push(w); }
      }
      if (isCycle) { loops++; edgesInLoops += compEdges / 2; }
    }
    if (requireComplete) {
      if (loops !== 1 || edgesInLoops !== onCount) return false;
      for (let i = 0; i < nV; i++) if (cellQ[i] > 0 && adj[i].length !== 2) return false;
      return true;
    }
    if (loops > 1) return false;
    if (loops === 1 && edgesInLoops < onCount) return false;
    if (loops === 1) {
      for (let i = 0; i < nV; i++) if (cellQ[i] > 0 && adj[i].length !== 2) return false;
    }
    return true;
  }

  function dfs(e) {
    nodes++;
    if (!propagate(e)) return null;
    if (!checkLoop(e, false)) return null;
    let pick = -1, bestScore = -1;
    for (let i = 0; i < nE; i++) {
      if (e[i] !== 0) continue;
      const [u, v] = edgeEnd[i];
      let sc = (cellQ[u] > 0 ? 4 : 0) + (cellQ[v] > 0 ? 4 : 0);
      for (const ei of cellEdges[u]) if (e[ei] === 1) sc += 3;
      for (const ei of cellEdges[v]) if (e[ei] === 1) sc += 3;
      if (sc > bestScore) { bestScore = sc; pick = i; }
    }
    if (pick === -1) return checkLoop(e, true) ? e : null;
    guesses++;
    for (const val of [1, 2]) {
      const next = e.slice();
      next[pick] = val;
      const res = dfs(next);
      if (res) return res;
    }
    return null;
  }

  let e = new Uint8Array(nE);
  if (mode === "baseline_local_deduction") {
    nodes = 1;
    propagate(e);
  } else {
    e = dfs(e) || e;
  }
  const actions = [];
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W - 1; c++) {
      if (e[hIdx(r, c)] === 1) actions.push(`mouse,left,${2 * c + 1},${2 * r + 1},${2 * c + 3},${2 * r + 1}`);
    }
  }
  for (let r = 0; r < H - 1; r++) {
    for (let c = 0; c < W; c++) {
      if (e[vIdx(r, c)] === 1) actions.push(`mouse,left,${2 * c + 1},${2 * r + 1},${2 * c + 1},${2 * r + 3}`);
    }
  }
  return { actions, stats: { nodes, guesses, prop_rounds: propRounds } };
}

// =====================================================================
// 7. TAPA (0=unk, 1=shaded, 2=unshaded; 8-neighbor cyclic block clues)
// =====================================================================
function tapaBlocks(bits) {
  // bits is array of 0/1 in cyclic order of length n (8 for interior, fewer on edges)
  const n = bits.length;
  if (bits.every((b) => b === 1)) return [n];
  if (bits.every((b) => b === 0)) return [0];
  let start = bits.findIndex((b) => b === 0);
  const blocks = [];
  let run = 0;
  for (let i = 0; i < n; i++) {
    const v = bits[(start + i) % n];
    if (v === 1) run++;
    else if (run > 0) { blocks.push(run); run = 0; }
  }
  if (run > 0) blocks.push(run);
  return blocks.sort((a, b) => a - b);
}

function solveTapa(p, mode) {
  const H = p.board.rows, W = p.board.cols;
  const g0 = new Uint8Array(H * W);
  const clues = [];
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const cell = p.board.getc(c * 2 + 1, r * 2 + 1);
      if (cell.qnums && cell.qnums.length > 0) {
        g0[r * W + c] = 2; // clue cells cannot be shaded
        const ring = [];
        for (const [dr, dc] of DIRS8) {
          const nr = r + dr, nc = c + dc;
          if (inBounds(nr, nc, H, W)) ring.push(nr * W + nc);
          else ring.push(-1); // out of bounds acts as unshaded gap
        }
        const target = [...cell.qnums].sort((a, b) => a - b);
        const targetSum = target.reduce((s, x) => s + x, 0);
        clues.push({ r, c, ring, target, targetSum });
      }
    }
  }
  function ringMatches(clue, g, allowPartial) {
    const unknownIdx = [];
    for (let i = 0; i < 8; i++) {
      const ci = clue.ring[i];
      if (ci !== -1 && g[ci] === 0) unknownIdx.push(i);
    }
    if (unknownIdx.length === 0) {
      const bits = clue.ring.map((ci) => (ci !== -1 && g[ci] === 1 ? 1 : 0));
      const bl = tapaBlocks(bits);
      return bl.length === clue.target.length && bl.every((v, k) => v === clue.target[k]);
    }
    if (!allowPartial) return false;
    let sh = 0;
    for (const ci of clue.ring) if (ci !== -1 && g[ci] === 1) sh++;
    if (sh > clue.targetSum || sh + unknownIdx.length < clue.targetSum) return false;
    return true;
  }

  let nodes = 0, guesses = 0, propRounds = 0;
  function propagate(g) {
    let changed = true;
    while (changed) {
      changed = false;
      propRounds++;
      // No 2x2 shaded
      for (let r = 0; r < H - 1; r++) {
        for (let c = 0; c < W - 1; c++) {
          const idxs = [r * W + c, r * W + c + 1, (r + 1) * W + c, (r + 1) * W + c + 1];
          let sh = 0, unk = -1;
          for (const k of idxs) {
            if (g[k] === 1) sh++;
            else if (g[k] === 0) unk = k;
          }
          if (sh === 4) return false;
          if (sh === 3 && unk !== -1) { g[unk] = 2; changed = true; }
        }
      }
      for (const cl of clues) {
        if (!ringMatches(cl, g, true)) return false;
        let sh = 0;
        const unks = [];
        for (const ci of cl.ring) {
          if (ci === -1) continue;
          if (g[ci] === 1) sh++;
          else if (g[ci] === 0) unks.push(ci);
        }
        if (sh === cl.targetSum && unks.length > 0) {
          for (const u of unks) { g[u] = 2; changed = true; }
        } else if (sh + unks.length === cl.targetSum && unks.length > 0) {
          for (const u of unks) { g[u] = 1; changed = true; }
        }
      }
      if (mode === "tas_csp_mrv") {
        // Check partial shaded connectivity via non-white cells
        const seen = new Uint8Array(H * W);
        let shadeComps = 0;
        for (let i = 0; i < H * W; i++) {
          if (g[i] !== 1 || seen[i]) continue;
          const q = [i]; seen[i] = 1;
          for (let qi = 0; qi < q.length; qi++) {
            const cur = q[qi];
            const cr = (cur / W) | 0, cc = cur % W;
            for (const [dr, dc] of DIRS) {
              const nr = cr + dr, nc = cc + dc;
              if (inBounds(nr, nc, H, W)) {
                const ni = nr * W + nc;
                if (!seen[ni] && g[ni] !== 2) { seen[ni] = 1; q.push(ni); }
              }
            }
          }
          shadeComps++;
        }
        if (shadeComps > 1) return false;
      }
    }
    return true;
  }

  function validComplete(g) {
    for (let i = 0; i < H * W; i++) if (g[i] === 0) return false;
    for (let r = 0; r < H - 1; r++) {
      for (let c = 0; c < W - 1; c++) {
        if (g[r * W + c] === 1 && g[r * W + c + 1] === 1 && g[(r + 1) * W + c] === 1 && g[(r + 1) * W + c + 1] === 1) return false;
      }
    }
    for (const cl of clues) if (!ringMatches(cl, g, false)) return false;
    return isConnected(H, W, (r, c) => g[r * W + c] === 1);
  }

  function dfs(g) {
    nodes++;
    if (!propagate(g)) return null;
    // MRV: pick unknown cell adjacent to most constrained clue
    let pick = -1, bestUnks = 1e9;
    for (const cl of clues) {
      const unks = [];
      for (const ci of cl.ring) if (ci !== -1 && g[ci] === 0) unks.push(ci);
      if (unks.length > 0 && unks.length < bestUnks) {
        bestUnks = unks.length;
        pick = unks[0];
      }
    }
    if (pick === -1) {
      for (let i = 0; i < H * W; i++) if (g[i] === 0) { pick = i; break; }
    }
    if (pick === -1) return validComplete(g) ? g : null;
    guesses++;
    for (const val of [1, 2]) {
      const next = g.slice();
      next[pick] = val;
      const res = dfs(next);
      if (res) return res;
    }
    return null;
  }

  let g = g0;
  if (mode === "baseline_local_deduction") {
    nodes = 1;
    propagate(g);
  } else {
    g = dfs(g) || g;
  }
  const actions = [];
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      if (g[r * W + c] === 1) actions.push(`mouse,left,${c * 2 + 1},${r * 2 + 1}`);
    }
  }
  return { actions, stats: { nodes, guesses, prop_rounds: propRounds } };
}

// =====================================================================
// 8. KAKURO (1..9 in white cells; unique digits per horizontal/vertical run)
// =====================================================================
function solveKakuro(p, mode) {
  const H = p.board.rows, W = p.board.cols;
  const isWhite = new Uint8Array(H * W);
  const runs = [];
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      if (p.board.getc(c * 2 + 1, r * 2 + 1).ques !== 51) isWhite[r * W + c] = 1;
    }
  }
  // Extract horizontal (qnum) and vertical (qnum2) runs from board cells
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const cell = p.board.getc(c * 2 + 1, r * 2 + 1);
      if (cell.ques !== 51) continue;
      if (cell.qnum > 0) {
        const cells = [];
        for (let cc = c + 1; cc < W && isWhite[r * W + cc]; cc++) cells.push(r * W + cc);
        if (cells.length) runs.push({ sum: cell.qnum, cells });
      }
      if (cell.qnum2 > 0) {
        const cells = [];
        for (let rr = r + 1; rr < H && isWhite[rr * W + c]; rr++) cells.push(rr * W + c);
        if (cells.length) runs.push({ sum: cell.qnum2, cells });
      }
    }
  }
  // Also check border clue excell row/col (bx=-1 / by=-1)
  for (let r = 0; r < H; r++) {
    const cell = p.board.getex(-1, r * 2 + 1);
    if (cell && cell.qnum > 0) {
      const cells = [];
      for (let cc = 0; cc < W && isWhite[r * W + cc]; cc++) cells.push(r * W + cc);
      if (cells.length) runs.push({ sum: cell.qnum, cells });
    }
  }
  for (let c = 0; c < W; c++) {
    const cell = p.board.getex(c * 2 + 1, -1);
    if (cell && cell.qnum2 > 0) {
      const cells = [];
      for (let rr = 0; rr < H && isWhite[rr * W + c]; rr++) cells.push(rr * W + c);
      if (cells.length) runs.push({ sum: cell.qnum2, cells });
    }
  }

  const cellRuns = Array.from({ length: H * W }, () => []);
  runs.forEach((rn, ri) => rn.cells.forEach((ci) => cellRuns[ci].push(ri)));

  function minMaxSum(k, usedMask) {
    let mn = 0, mx = 0, c1 = 0, c2 = 0;
    for (let d = 1; d <= 9 && c1 < k; d++) if (!(usedMask & (1 << d))) { mn += d; c1++; }
    for (let d = 9; d >= 1 && c2 < k; d--) if (!(usedMask & (1 << d))) { mx += d; c2++; }
    return [c1 === k ? mn : 1e9, c2 === k ? mx : -1];
  }

  let nodes = 0, guesses = 0, propRounds = 0;
  function propagate(val) {
    let changed = true;
    while (changed) {
      changed = false;
      propRounds++;
      for (const rn of runs) {
        let sum = 0, mask = 0;
        const unks = [];
        for (const ci of rn.cells) {
          if (val[ci] > 0) {
            const bit = 1 << val[ci];
            if (mask & bit) return false;
            mask |= bit;
            sum += val[ci];
          } else {
            unks.push(ci);
          }
        }
        const rem = rn.sum - sum;
        if (unks.length === 0) {
          if (rem !== 0) return false;
        } else if (unks.length === 1) {
          if (rem < 1 || rem > 9 || (mask & (1 << rem))) return false;
          val[unks[0]] = rem;
          changed = true;
        } else if (mode === "tas_csp_mrv") {
          const [mn, mx] = minMaxSum(unks.length, mask);
          if (rem < mn || rem > mx) return false;
        }
      }
    }
    return true;
  }

  function candidates(val, ci) {
    let forb = 0;
    for (const ri of cellRuns[ci]) {
      for (const o of runs[ri].cells) if (val[o] > 0) forb |= 1 << val[o];
    }
    const cands = [];
    for (let d = 1; d <= 9; d++) {
      if (forb & (1 << d)) continue;
      let ok = true;
      for (const ri of cellRuns[ci]) {
        const rn = runs[ri];
        let sum = d, unks = 0, mask = 1 << d;
        for (const o of rn.cells) {
          if (o === ci) continue;
          if (val[o] > 0) { sum += val[o]; mask |= 1 << val[o]; }
          else unks++;
        }
        const rem = rn.sum - sum;
        if (unks === 0 && rem !== 0) { ok = false; break; }
        if (unks > 0) {
          const [mn, mx] = minMaxSum(unks, mask);
          if (rem < mn || rem > mx) { ok = false; break; }
        }
      }
      if (ok) cands.push(d);
    }
    return cands;
  }

  function dfs(val) {
    nodes++;
    if (!propagate(val)) return null;
    let pick = -1, bestCands = null;
    for (let i = 0; i < H * W; i++) {
      if (!isWhite[i] || val[i] > 0) continue;
      const cs = candidates(val, i);
      if (cs.length === 0) return null;
      if (!bestCands || cs.length < bestCands.length) {
        bestCands = cs;
        pick = i;
      }
    }
    if (pick === -1) return val;
    guesses++;
    for (const d of bestCands) {
      const next = val.slice();
      next[pick] = d;
      const res = dfs(next);
      if (res) return res;
    }
    return null;
  }

  let val = new Int8Array(H * W);
  if (mode === "baseline_local_deduction") {
    nodes = 1;
    propagate(val);
  } else {
    val = dfs(val) || val;
  }
  const actions = [];
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const v = val[r * W + c];
      if (isWhite[r * W + c] && v > 0) {
        actions.push(`cursor,${c * 2 + 1},${r * 2 + 1};key,${v}`);
      }
    }
  }
  return { actions, stats: { nodes, guesses, prop_rounds: propRounds } };
}

export function solvePuzzle(level, mode) {
  const p = openPuzzle(level.puzzle_url);
  switch (level.pid) {
    case "nurikabe": return solveNurikabe(p, mode);
    case "slither": return solveSlither(p, mode);
    case "lightup": return solveLightup(p, mode);
    case "shikaku": return solveShikaku(p, mode);
    case "heyawake": return solveHeyawake(p, mode);
    case "mashu": return solveMashu(p, mode);
    case "tapa": return solveTapa(p, mode);
    case "kakuro": return solveKakuro(p, mode);
    default: throw new Error(`Unsupported pid: ${level.pid}`);
  }
}
