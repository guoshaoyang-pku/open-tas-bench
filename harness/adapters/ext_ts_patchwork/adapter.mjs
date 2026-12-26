import crypto from "node:crypto";
import { boot } from "./upstream/engine/engine.ts";

export const UPSTREAM_REPO = "https://github.com/outsidedata/patchwork";
export const UPSTREAM_COMMIT = "55c0aa0effbbd4abf16ef86893b4c2ba31e147b7";
export const UPSTREAM_LICENSE = "MIT";
export const GAME_ID = "ext_ts_patchwork";
export const METRIC_LABEL =
  "Patchwork score margin (agent_score - opponent_score; higher is better, positive = win)";

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

// Deterministic Math.random shim (defense-in-depth; engine.ts itself uses seeded w.die())
function makeMulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function withSeededMathRandom(seed, fn) {
  const orig = Math.random;
  Math.random = makeMulberry32(seed);
  try {
    return fn();
  } finally {
    Math.random = orig;
  }
}

// Canonical polyomino patch templates: [name, cells, coords]
const PATCH_TEMPLATES = [
  { name: "I2", coords: [[0, 0], [0, 1]] },
  { name: "I3", coords: [[0, 0], [0, 1], [0, 2]] },
  { name: "L3", coords: [[0, 0], [1, 0], [1, 1]] },
  { name: "O4", coords: [[0, 0], [0, 1], [1, 0], [1, 1]] },
  { name: "I4", coords: [[0, 0], [0, 1], [0, 2], [0, 3]] },
  { name: "T4", coords: [[0, 0], [0, 1], [0, 2], [1, 1]] },
  { name: "L4", coords: [[0, 0], [1, 0], [2, 0], [2, 1]] },
  { name: "Z4", coords: [[0, 0], [0, 1], [1, 1], [1, 2]] },
  { name: "P5", coords: [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0]] },
  { name: "T5", coords: [[0, 0], [0, 1], [0, 2], [1, 1], [2, 1]] },
  { name: "X5", coords: [[0, 1], [1, 0], [1, 1], [1, 2], [2, 1]] },
  { name: "U5", coords: [[0, 0], [0, 2], [1, 0], [1, 1], [1, 2]] },
  { name: "F5", coords: [[0, 1], [0, 2], [1, 0], [1, 1], [2, 1]] },
  { name: "I5", coords: [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]] },
  { name: "B6", coords: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]] },
];

function normalizeCoords(coords) {
  let minR = Infinity;
  let minC = Infinity;
  for (const [r, c] of coords) {
    if (r < minR) minR = r;
    if (c < minC) minC = c;
  }
  return coords
    .map(([r, c]) => [r - minR, c - minC])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

function uniqueOrientations(coords) {
  const seen = new Set();
  const out = [];
  let cur = coords;
  for (let rot = 0; rot < 4; rot++) {
    const n1 = normalizeCoords(cur);
    const k1 = n1.map(([r, c]) => `${r},${c}`).join(";");
    if (!seen.has(k1)) {
      seen.add(k1);
      out.push(n1);
    }
    const flipped = cur.map(([r, c]) => [r, -c]);
    const n2 = normalizeCoords(flipped);
    const k2 = n2.map(([r, c]) => `${r},${c}`).join(";");
    if (!seen.has(k2)) {
      seen.add(k2);
      out.push(n2);
    }
    cur = cur.map(([r, c]) => [c, -r]);
  }
  return out;
}

const TEMPLATE_ORIENTS = PATCH_TEMPLATES.map((t) => uniqueOrientations(t.coords));

function canPlace(grid, size, coords, r0, c0) {
  for (let i = 0; i < coords.length; i++) {
    const r = r0 + coords[i][0];
    const c = c0 + coords[i][1];
    if (r < 0 || r >= size || c < 0 || c >= size) return false;
    if ((grid[r] & (1 << c)) !== 0) return false;
  }
  return true;
}

function placeCoords(grid, coords, r0, c0) {
  for (let i = 0; i < coords.length; i++) {
    const r = r0 + coords[i][0];
    const c = c0 + coords[i][1];
    grid[r] |= 1 << c;
  }
}

function placeSingleLeather(grid, size) {
  // Deterministic placement: first empty cell from top-left
  for (let r = 0; r < size; r++) {
    const row = grid[r];
    for (let c = 0; c < size; c++) {
      if ((row & (1 << c)) === 0) {
        grid[r] |= 1 << c;
        return [r, c];
      }
    }
  }
  return null;
}

function findBestPlacement(grid, size, templateIdx) {
  const orients = TEMPLATE_ORIENTS[templateIdx];
  let best = null;
  let bestScore = -1e9;
  for (let oi = 0; oi < orients.length; oi++) {
    const coords = orients[oi];
    let maxR = 0;
    let maxC = 0;
    for (let i = 0; i < coords.length; i++) {
      if (coords[i][0] > maxR) maxR = coords[i][0];
      if (coords[i][1] > maxC) maxC = coords[i][1];
    }
    for (let r = 0; r <= size - 1 - maxR; r++) {
      for (let c = 0; c <= size - 1 - maxC; c++) {
        if (!canPlace(grid, size, coords, r, c)) continue;
        // Deterministic compactness heuristic: prefer top-left + adjacent filled cells + edge contact
        let adj = 0;
        for (let i = 0; i < coords.length; i++) {
          const rr = r + coords[i][0];
          const cc = c + coords[i][1];
          if (rr === 0 || (grid[rr - 1] & (1 << cc)) !== 0) adj++;
          if (rr === size - 1 || (grid[rr + 1] & (1 << cc)) !== 0) adj++;
          if (cc === 0 || (grid[rr] & (1 << (cc - 1))) !== 0) adj++;
          if (cc === size - 1 || (grid[rr] & (1 << (cc + 1))) !== 0) adj++;
        }
        const score = adj * 10 - (r + c) * 0.5;
        if (score > bestScore) {
          bestScore = score;
          best = { orient: oi, r, c };
        }
      }
    }
  }
  return best;
}

function countFilled(grid, size) {
  let filled = 0;
  for (let r = 0; r < size; r++) {
    let x = grid[r];
    while (x) {
      x &= x - 1;
      filled++;
    }
  }
  return filled;
}

function hasSquareBonus(grid, size, k) {
  if (k <= 0 || k > size) return false;
  const fullMask = (1 << k) - 1;
  for (let r = 0; r <= size - k; r++) {
    for (let c = 0; c <= size - k; c++) {
      let ok = true;
      for (let dr = 0; dr < k; dr++) {
        if (((grid[r + dr] >>> c) & fullMask) !== fullMask) {
          ok = false;
          break;
        }
      }
      if (ok) return true;
    }
  }
  return false;
}

function maxFilledSquareProximity(grid, size, k) {
  // Fractional progress toward completing a k x k square (0..k*k)
  let best = 0;
  for (let r = 0; r <= size - k; r++) {
    for (let c = 0; c <= size - k; c++) {
      let cnt = 0;
      for (let dr = 0; dr < k; dr++) {
        let m = (grid[r + dr] >>> c) & ((1 << k) - 1);
        while (m) {
          m &= m - 1;
          cnt++;
        }
      }
      if (cnt > best) best = cnt;
    }
  }
  return best;
}

function playerScore(g, p) {
  const filled = countFilled(p.grid, g.quiltSize);
  const empty = g.quiltSize * g.quiltSize - filled;
  return p.buttons - 2 * empty + (p.bonus7x7 ? 7 : 0);
}

function getCurrentSeat(g) {
  if (g.done) return -1;
  const p0 = g.players[0];
  const p1 = g.players[1];
  if (p0.pos < p1.pos) return 0;
  if (p1.pos < p0.pos) return 1;
  return g.lastMoved; // tie goes to player who moved most recently (on top)
}

function applyAdvanceEffects(g, seat, oldPos, newPos) {
  const p = g.players[seat];
  let gatesCrossed = 0;
  for (let i = 0; i < g.incomeGates.length; i++) {
    const gate = g.incomeGates[i];
    if (oldPos < gate && newPos >= gate) gatesCrossed++;
  }
  if (gatesCrossed > 0) {
    p.buttons += p.income * gatesCrossed;
  }
  for (let i = 0; i < g.leatherSpots.length; i++) {
    const spot = g.leatherSpots[i];
    if (oldPos < spot && newPos >= spot && !g.leatherTaken[i]) {
      g.leatherTaken[i] = true;
      const cell = placeSingleLeather(p.grid, g.quiltSize);
      if (cell) p.filledCache++;
    }
  }
}

function checkGameEndAndBonus(g, seat) {
  const p = g.players[seat];
  if (!g.bonusClaimed && hasSquareBonus(p.grid, g.quiltSize, g.bonusSize)) {
    g.bonusClaimed = true;
    p.bonus7x7 = true;
  }
  if (g.players[0].pos >= g.trackLen && g.players[1].pos >= g.trackLen) {
    g.done = true;
  }
}

function generateRing(die, scenario) {
  const ring = [];
  const style = scenario.pool_style;
  for (let i = 0; i < scenario.ring_size; i++) {
    let tIdx = Math.floor(die() * PATCH_TEMPLATES.length);
    if (style === "dense_poly" && tIdx < 3) tIdx = 3 + Math.floor(die() * (PATCH_TEMPLATES.length - 3));
    const coords = PATCH_TEMPLATES[tIdx].coords;
    const cells = coords.length;

    let buttonCost = Math.floor(die() * 9) + 1;
    let timeCost = Math.floor(die() * 5) + 1;
    let income = Math.floor(die() * 3);

    if (style === "tempo") {
      timeCost = Math.max(1, Math.floor(die() * 3) + 1);
      buttonCost = Math.floor(die() * 7) + 1;
    } else if (style === "economy") {
      income = Math.floor(die() * 4);
      buttonCost = Math.floor(die() * 8) + 2;
    } else if (style === "high_cost") {
      buttonCost = Math.floor(die() * 10) + 3;
      timeCost = Math.floor(die() * 5) + 2;
    } else if (style === "scarce_income") {
      income = die() < 0.55 ? 0 : 1 + Math.floor(die() * 2);
      buttonCost = Math.floor(die() * 8) + 1;
    }

    // Balance extreme outliers slightly
    if (cells >= 5 && timeCost === 1 && buttonCost < 3) buttonCost += 2;

    ring.push({
      id: i + 1,
      templateIdx: tIdx,
      name: PATCH_TEMPLATES[tIdx].name,
      cells,
      buttonCost,
      timeCost,
      income,
    });
  }
  return ring;
}

// The engine.ts Sim definition running unmodified upstream boot/step/save/load
export const patchworkSim = {
  game: {
    open: ["init", "buy", "pass"],
    acts: {
      init(me, w, _seat, cfgJson) {
        if (me.data.initialized) return;
        const cfg = JSON.parse(cfgJson);
        const ring = generateRing(w.die, cfg);
        me.data.initialized = true;
        me.data.trackLen = cfg.track_len;
        me.data.quiltSize = cfg.quilt_size;
        me.data.bonusSize = cfg.bonus_size;
        me.data.incomeGates = cfg.income_gates.slice();
        me.data.leatherSpots = cfg.leather_spots.slice();
        me.data.leatherTaken = cfg.leather_spots.map(() => false);
        me.data.ring = ring;
        me.data.spool = 0;
        me.data.players = [
          {
            pos: 0,
            buttons: cfg.start_buttons,
            income: 0,
            grid: new Array(cfg.quilt_size).fill(0),
            filledCache: 0,
            bonus7x7: false,
            patchesBought: 0,
          },
          {
            pos: 0,
            buttons: cfg.start_buttons,
            income: 0,
            grid: new Array(cfg.quilt_size).fill(0),
            filledCache: 0,
            bonus7x7: false,
            patchesBought: 0,
          },
        ];
        me.data.lastMoved = 0; // Seat 0 starts on top
        me.data.bonusClaimed = false;
        me.data.done = false;
        me.data.plies = 0;
      },
      buy(me, _w, seat, slot, orient, r, c) {
        const g = me.data;
        if (g.done || getCurrentSeat(g) !== seat) return;
        if (slot < 0 || slot > 2 || slot >= g.ring.length) return;
        const idx = (g.spool + slot) % g.ring.length;
        const tile = g.ring[idx];
        const p = g.players[seat];
        if (p.buttons < tile.buttonCost) return;
        const coords = TEMPLATE_ORIENTS[tile.templateIdx][orient];
        if (!coords || !canPlace(p.grid, g.quiltSize, coords, r, c)) return;

        p.buttons -= tile.buttonCost;
        p.income += tile.income;
        p.patchesBought++;
        placeCoords(p.grid, coords, r, c);
        p.filledCache += tile.cells;

        const oldPos = p.pos;
        const newPos = Math.min(g.trackLen, oldPos + tile.timeCost);
        p.pos = newPos;
        g.lastMoved = seat;

        // Remove tile from ring and advance spool
        g.ring.splice(idx, 1);
        g.spool = g.ring.length > 0 ? idx % g.ring.length : 0;

        applyAdvanceEffects(g, seat, oldPos, newPos);
        checkGameEndAndBonus(g, seat);
        g.plies++;
      },
      pass(me, _w, seat) {
        const g = me.data;
        if (g.done || getCurrentSeat(g) !== seat) return;
        const p = g.players[seat];
        const opp = g.players[1 - seat];
        const oldPos = p.pos;
        const newPos = Math.min(g.trackLen, Math.max(oldPos + 1, opp.pos + 1));
        const delta = newPos - oldPos;
        p.buttons += delta;
        p.pos = newPos;
        g.lastMoved = seat;

        applyAdvanceEffects(g, seat, oldPos, newPos);
        checkGameEndAndBonus(g, seat);
        g.plies++;
      },
    },
  },
};

function getGameRow(truth) {
  return truth.rows[0].data;
}

function legalMoves(g, seat) {
  const moves = [];
  if (g.done || getCurrentSeat(g) !== seat) return moves;
  const p = g.players[seat];
  const limit = Math.min(3, g.ring.length);
  for (let slot = 0; slot < limit; slot++) {
    const tile = g.ring[(g.spool + slot) % g.ring.length];
    if (p.buttons >= tile.buttonCost) {
      const place = findBestPlacement(p.grid, g.quiltSize, tile.templateIdx);
      if (place) {
        moves.push({
          type: "buy",
          slot,
          tileId: tile.id,
          tileName: tile.name,
          buttonCost: tile.buttonCost,
          timeCost: tile.timeCost,
          income: tile.income,
          cells: tile.cells,
          orient: place.orient,
          r: place.r,
          c: place.c,
        });
      }
    }
  }
  moves.push({ type: "pass" });
  return moves;
}

function sendAndStep(truth, seqRef, seat, action, args) {
  truth.inbox(seat, {
    seq: seqRef.seq++,
    n: truth.n,
    id: 1,
    action,
    args,
  });
  truth.step(1 / 60);
}

function remainingGates(g, pos) {
  let c = 0;
  for (let i = 0; i < g.incomeGates.length; i++) {
    if (pos < g.incomeGates[i]) c++;
  }
  return c;
}

// Strategic evaluation function from perspective of `povSeat`
function evaluateState(g, povSeat) {
  const me = g.players[povSeat];
  const opp = g.players[1 - povSeat];

  const myScore = playerScore(g, me);
  const oppScore = playerScore(g, opp);
  if (g.done) {
    const diff = myScore - oppScore;
    if (diff > 0) return 10000 + diff;
    if (diff < 0) return -10000 + diff;
    return 0;
  }

  const myGates = remainingGates(g, me.pos);
  const oppGates = remainingGates(g, opp.pos);

  // Projected future income value (discounted slightly so late income matters less)
  const myIncomeVal = me.income * myGates * 0.92;
  const oppIncomeVal = opp.income * oppGates * 0.92;

  // Tempo bonus: being behind on the time track grants extra turns
  const tempoDiff = opp.pos - me.pos;

  // Proximity to the 7x7 (or k x k) bonus if unclaimed
  let bonusProx = 0;
  if (!g.bonusClaimed) {
    const myP = maxFilledSquareProximity(me.grid, g.quiltSize, g.bonusSize);
    const oppP = maxFilledSquareProximity(opp.grid, g.quiltSize, g.bonusSize);
    bonusProx = (myP - oppP) * 0.35;
  }

  // Slight bonus for liquidity when buttons are very low
  const myLiq = me.buttons >= 4 ? 0 : -(4 - me.buttons) * 0.4;
  const oppLiq = opp.buttons >= 4 ? 0 : -(4 - opp.buttons) * 0.4;

  return (myScore - oppScore) + (myIncomeVal - oppIncomeVal) + tempoDiff * 0.45 + bonusProx + (myLiq - oppLiq);
}

// Weaker baseline: immediate greedy button/cost heuristic (no lookahead)
function pickGreedyMove(truth, seat) {
  const g = getGameRow(truth);
  const moves = legalMoves(g, seat);
  let bestMove = moves[moves.length - 1];
  let bestScore = -1e9;
  const p = g.players[seat];
  const opp = g.players[1 - seat];

  for (const m of moves) {
    let sc;
    if (m.type === "buy") {
      // Purely local heuristic: ignores remaining income gates & opponent response
      sc = m.cells * 2.0 + m.income * 1.5 - m.buttonCost * 1.0 - m.timeCost * 0.45;
    } else {
      const delta = Math.min(g.trackLen, Math.max(p.pos + 1, opp.pos + 1)) - p.pos;
      sc = delta * 0.75;
    }
    if (sc > bestScore) {
      bestScore = sc;
      bestMove = m;
    }
  }
  return { move: bestMove, nodes: moves.length, maxDepth: 1 };
}

// Deterministic alpha-beta search using engine.ts save()/load() snapshots
function pickAlphaBetaMove(truth, rootSeat, maxDepth, nodeBudget) {
  let nodes = 0;
  let maxDepthSeen = 0;
  const rootSnap = truth.save();
  const rootSeq = 1;

  function negamax(depth, alpha, beta) {
    nodes++;
    const dUsed = maxDepth - depth;
    if (dUsed > maxDepthSeen) maxDepthSeen = dUsed;

    const g = getGameRow(truth);
    if (g.done || depth === 0 || nodes >= nodeBudget) {
      const curSeat = getCurrentSeat(g);
      if (curSeat < 0) return evaluateState(g, rootSeat);
      return evaluateState(g, curSeat);
    }

    const seat = getCurrentSeat(g);
    const moves = legalMoves(g, seat);
    // Deterministic move ordering: buys with higher (income*2 + cells - cost) first, then pass
    moves.sort((a, b) => {
      const sa = a.type === "buy" ? a.income * 2.5 + a.cells * 2 - a.buttonCost * 0.6 : -99;
      const sb = b.type === "buy" ? b.income * 2.5 + b.cells * 2 - b.buttonCost * 0.6 : -99;
      return sb - sa;
    });

    const snap = truth.save();
    let bestVal = -Infinity;

    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      const seqRef = { seq: 1 };
      if (m.type === "buy") {
        sendAndStep(truth, seqRef, seat, "buy", [m.slot, m.orient, m.r, m.c]);
      } else {
        sendAndStep(truth, seqRef, seat, "pass", []);
      }

      const nextG = getGameRow(truth);
      const nextSeat = getCurrentSeat(nextG);
      let val;
      if (nextG.done) {
        val = evaluateState(nextG, seat);
      } else if (nextSeat === seat) {
        // Same player moves again (Patchwork extra turn!) — do NOT negate
        val = negamax(depth - 1, alpha, beta);
      } else {
        val = -negamax(depth - 1, -beta, -alpha);
      }

      truth.load(snap);

      if (val > bestVal) bestVal = val;
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
      if (nodes >= nodeBudget) break;
    }

    return bestVal;
  }

  const g = getGameRow(truth);
  const moves = legalMoves(g, rootSeat);
  let bestMove = moves[moves.length - 1];
  let bestVal = -Infinity;

  // Root-level deterministic ordering
  moves.sort((a, b) => {
    const sa = a.type === "buy" ? a.income * 2.5 + a.cells * 2 - a.buttonCost * 0.6 : -99;
    const sb = b.type === "buy" ? b.income * 2.5 + b.cells * 2 - b.buttonCost * 0.6 : -99;
    return sb - sa;
  });

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const seqRef = { seq: rootSeq };
    if (m.type === "buy") {
      sendAndStep(truth, seqRef, rootSeat, "buy", [m.slot, m.orient, m.r, m.c]);
    } else {
      sendAndStep(truth, seqRef, rootSeat, "pass", []);
    }

    const nextG = getGameRow(truth);
    const nextSeat = getCurrentSeat(nextG);
    let val;
    if (nextG.done) {
      val = evaluateState(nextG, rootSeat);
    } else if (nextSeat === rootSeat) {
      val = negamax(maxDepth - 1, -Infinity, Infinity);
    } else {
      val = -negamax(maxDepth - 1, -Infinity, Infinity);
    }

    truth.load(rootSnap);

    if (val > bestVal) {
      bestVal = val;
      bestMove = m;
    }
    if (nodes >= nodeBudget) break;
  }

  return { move: bestMove, nodes, maxDepth: maxDepthSeen };
}

function formatAction(seat, move, gAfter) {
  const p = gAfter.players[seat];
  if (move.type === "buy") {
    return `P${seat}:buy:${move.slot}#${move.tileId}@${move.r},${move.c}r${move.orient}`;
  }
  return `P${seat}:pass->${p.pos}`;
}

export function runMatch(scenario, agentId) {
  const t0 = performance.now();
  return withSeededMathRandom(scenario.rng_seed, () => {
    const scene = {
      world: { seed: scenario.rng_seed },
      prefabs: {
        game: { initialized: false },
      },
      actors: [{ is: "game" }],
      seats: 2,
    };

    const truth = boot(scene, patchworkSim);
    truth.open(); // seat 0
    truth.open(); // seat 1

    const seqRef = { seq: 1 };
    sendAndStep(truth, seqRef, 0, "init", [JSON.stringify(scenario)]);

    const actions = [];
    let agentMoves = 0;
    let totalNodes = 0;
    let maxDepthSeen = 0;
    const maxPlies = 180;

    while (true) {
      const g = getGameRow(truth);
      if (g.done || g.plies >= maxPlies) break;
      const seat = getCurrentSeat(g);
      let decision;

      if (seat === scenario.agent_seat) {
        if (agentId === "baseline_greedy_v1") {
          decision = pickGreedyMove(truth, seat);
        } else if (agentId === "tas_alphabeta_v1") {
          decision = pickAlphaBetaMove(truth, seat, scenario.tas_depth, scenario.tas_node_budget);
        } else {
          throw new Error(`Unknown agentId: ${agentId}`);
        }
        agentMoves++;
        totalNodes += decision.nodes;
        if (decision.maxDepth > maxDepthSeen) maxDepthSeen = decision.maxDepth;
      } else {
        decision = pickAlphaBetaMove(truth, seat, scenario.opp_depth, scenario.opp_node_budget);
      }

      const m = decision.move;
      if (m.type === "buy") {
        sendAndStep(truth, seqRef, seat, "buy", [m.slot, m.orient, m.r, m.c]);
      } else {
        sendAndStep(truth, seqRef, seat, "pass", []);
      }

      const gAfter = getGameRow(truth);
      actions.push(formatAction(seat, m, gAfter));
    }

    const gEnd = getGameRow(truth);
    const agentP = gEnd.players[scenario.agent_seat];
    const oppP = gEnd.players[1 - scenario.agent_seat];
    const agentScore = playerScore(gEnd, agentP);
    const oppScore = playerScore(gEnd, oppP);
    const margin = agentScore - oppScore;
    const solved = margin > 0;
    const outcome = margin > 0 ? "win" : margin < 0 ? "loss" : "draw";

    const actionsStr = JSON.stringify(actions);
    const finalSnap = truth.save();
    const stateStr = JSON.stringify(finalSnap.rows[0].data);
    const actionsSha = sha256Hex(actionsStr);
    const stateSha = sha256Hex(stateStr);
    const detHash = sha256Hex(
      JSON.stringify({
        game_id: GAME_ID,
        commit_sha: UPSTREAM_COMMIT,
        level_id: scenario.level_id,
        rng_seed: scenario.rng_seed,
        agent_id: agentId,
        actions_sha256: actionsSha,
        state_sha256: stateSha,
        final_score: margin,
        solved,
      })
    );

    const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(3));

    return {
      actions,
      final_score: margin,
      agent_score: agentScore,
      opp_score: oppScore,
      agent_buttons: agentP.buttons,
      opp_buttons: oppP.buttons,
      agent_income: agentP.income,
      opp_income: oppP.income,
      agent_filled: countFilled(agentP.grid, gEnd.quiltSize),
      opp_filled: countFilled(oppP.grid, gEnd.quiltSize),
      agent_patches: agentP.patchesBought,
      opp_patches: oppP.patchesBought,
      agent_bonus: agentP.bonus7x7,
      opp_bonus: oppP.bonus7x7,
      total_cells: gEnd.quiltSize * gEnd.quiltSize,
      tiles_remaining: gEnd.ring.length,
      frames_or_moves: agentMoves,
      total_plies: gEnd.plies,
      outcome,
      solved,
      search_nodes: totalNodes,
      max_depth_seen: maxDepthSeen,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      determinism_hash: detHash,
      elapsed_sec: elapsedSec,
    };
  });
}
