import {
  startRun,
  stepRun,
  summarizeRun,
  createBotStateView,
  createEmptyBotMemory,
  updateBotMemory,
  balancedPolicy,
  cautiousPolicy,
  aggressivePolicy,
} from "./engine.bundle.mjs";
import { FINAL_FLOOR, MAX_TURNS } from "./scenarios.mjs";

const WALKABLE = new Set(["floor", "door", "water", "stairs_down", "entrance"]);
const DIRS = [
  { name: "northwest", dx: -1, dy: -1 },
  { name: "north", dx: 0, dy: -1 },
  { name: "northeast", dx: 1, dy: -1 },
  { name: "west", dx: -1, dy: 0 },
  { name: "east", dx: 1, dy: 0 },
  { name: "southwest", dx: -1, dy: 1 },
  { name: "south", dx: 0, dy: 1 },
  { name: "southeast", dx: 1, dy: 1 },
];
const DIR_BY_NAME = new Map(DIRS.map((d) => [d.name, d]));

export function computeScore(terminal, depth, turns) {
  if (terminal === "WIN") return 10000 - turns;
  return depth * 100;
}

function getGoalPos(state) {
  const op = state.floor.geometry.opaque;
  if (state.run.depth >= FINAL_FLOOR) {
    const h = op?.knowledge?.run?.hoard;
    if (h?.position) return h.position;
    const feats = op?.knowledge?.decorativeFeatures || [];
    const hf = feats.find((f) => f.kind === "hoard");
    if (hf) return { x: hf.x, y: hf.y };
  }
  return op?.knowledge?.run?.stairsDown || null;
}

function bfsDistances(state, goal, avoidTraps = false) {
  const op = state.floor.geometry.opaque;
  const w = op.width;
  const h = op.height;
  const tiles = op.tiles;
  const dist = new Int32Array(w * h).fill(1e9);
  if (!goal) return { w, h, dist };
  const traps = avoidTraps
    ? new Set(
        Object.values(state.entities || {})
          .filter((e) => e.kind === "trap")
          .map((e) => e.position.y * w + e.position.x),
      )
    : null;
  const qx = new Int32Array(w * h);
  const qy = new Int32Array(w * h);
  let head = 0;
  let tail = 0;
  dist[goal.y * w + goal.x] = 0;
  qx[tail] = goal.x;
  qy[tail] = goal.y;
  tail += 1;
  while (head < tail) {
    const cx = qx[head];
    const cy = qy[head];
    head += 1;
    const cd = dist[cy * w + cx];
    for (const d of DIRS) {
      const nx = cx + d.dx;
      const ny = cy + d.dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (dist[ni] <= cd + 1) continue;
      const cell = tiles[ni];
      if (!cell || !WALKABLE.has(cell.terrain)) continue;
      if (
        traps &&
        traps.has(ni) &&
        !(nx === state.player.position.x && ny === state.player.position.y)
      ) {
        continue;
      }
      dist[ni] = cd + 1;
      qx[tail] = nx;
      qy[tail] = ny;
      tail += 1;
    }
  }
  return { w, h, dist };
}

function summarizeResult(state, actions, extra = {}) {
  const s = summarizeRun(state);
  const terminal = state.run.terminalStatus;
  const solved = terminal === "WIN";
  return {
    terminal,
    solved,
    depth: s.depth,
    turns: s.turns,
    kills: s.kills,
    hp: state.player.hp.current,
    maxHp: state.player.hp.max,
    score: computeScore(terminal, s.depth, s.turns),
    actions,
    state,
    ...extra,
  };
}

export function runBaseline(provider, seed, maxTurns = MAX_TURNS) {
  let state = startRun(seed, provider).state;
  let memory = createEmptyBotMemory();
  const actions = [];
  while (state.run.terminalStatus === "ACTIVE" && actions.length < maxTurns) {
    const view = createBotStateView(state, { policyName: "balanced", memory });
    memory = updateBotMemory(memory, view);
    const act = balancedPolicy.decide(view);
    const res = stepRun(state, act, provider);
    if (!res.ok) break;
    actions.push(act);
    state = res.state;
  }
  return summarizeResult(state, actions, { strategy: "baseline_balanced" });
}

function chooseLookaheadStep(state, provider, policy, polAct, bfs, goal, floorVisits, rushWeight, hpDeltaWeight, policyBonus, topMoves, floorTurns, rushAfter) {
  const { x, y } = state.player.position;
  const pk = `${x},${y}`;
  const { w, h, dist } = bfs;
  const op = state.floor.geometry.opaque;

  const cands = [];
  const seenKey = new Set();
  const addCand = (a) => {
    if (!a) return;
    const k = JSON.stringify(a);
    if (seenKey.has(k)) return;
    seenKey.add(k);
    cands.push(a);
  };

  if (goal && x === goal.x && y === goal.y) {
    addCand(
      state.run.depth >= FINAL_FLOOR
        ? { kind: "take_hoard" }
        : { kind: "descend" },
    );
  }
  if (polAct && polAct.kind !== "abort") addCand(polAct);

  const enemies = Object.values(state.entities || {}).filter(
    (e) => e.kind === "enemy" && e.currentHP > 0,
  );
  const adj = enemies.filter(
    (e) => Math.abs(e.position.x - x) <= 1 && Math.abs(e.position.y - y) <= 1,
  );
  const mvs = [];
  for (const d of DIRS) {
    const nx = x + d.dx;
    const ny = y + d.dy;
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
    if (!WALKABLE.has(op.tiles[ny * w + nx]?.terrain)) continue;
    const blocker = adj.find(
      (e) => e.position.x === nx && e.position.y === ny,
    );
    if (blocker) {
      mvs.push({
        act: { kind: "attack", targetId: blocker.id },
        nd: dist[ny * w + nx] + 0.5,
      });
    } else {
      mvs.push({
        act: { kind: "move", direction: d.name },
        nd: dist[ny * w + nx],
      });
    }
  }
  mvs.sort((a, b) => a.nd - b.nd);
  for (const m of mvs.slice(0, topMoves)) addCand(m.act);

  const stuckHere = (floorVisits.get(pk) || 0) >= 4;
  if (stuckHere) {
    for (const e of adj.slice(0, 2)) {
      addCand({ kind: "attack", targetId: e.id });
    }
  }

  let best = null;
  let bestSc = -1e18;
  const curDepth = state.run.depth;
  const curDist = dist[y * w + x];
  const curHp = state.player.hp.current;
  const curMaxHp = state.player.hp.max;
  const polKey = polAct ? JSON.stringify(polAct) : "";

  for (const a of cands) {
    const res = stepRun(state, a, provider);
    if (!res.ok) continue;
    const ns = res.state;
    if (ns.run.terminalStatus === "WIN") {
      return { act: a, state: ns };
    }
    if (
      ns.run.terminalStatus === "LOSS" ||
      ns.run.terminalStatus === "ABORTED"
    ) {
      continue;
    }
    if (ns.run.turn === state.run.turn) continue;

    let sc = 0;
    if (ns.run.depth > curDepth) {
      sc = 1e9 + ns.player.hp.current * 10;
    } else {
      const nx = ns.player.position.x;
      const ny = ns.player.position.y;
      const nd = dist[ny * w + nx];
      const hpDelta = ns.player.hp.current - curHp;
      const maxHpDelta = ns.player.hp.max - curMaxHp;
      const progress = curDist < 1e8 && nd < 1e8 ? curDist - nd : 0;
      const isPol = JSON.stringify(a) === polKey;
      const visitsNext = floorVisits.get(`${nx},${ny}`) || 0;
      sc =
        progress * rushWeight +
        hpDelta * hpDeltaWeight +
        maxHpDelta * 140 -
        visitsNext * 28 +
        (a.kind === "use_item" && hpDelta > 0 ? 500 : 0) +
        (a.kind === "pickup" ? 30 : 0) +
        (a.kind === "attack" && stuckHere ? 120 : 0) +
        (isPol && floorTurns < rushAfter ? policyBonus : 0);
      if (ns.player.hp.current <= 5) sc -= 800;
      if (progress === 0 && a.kind === "move") {
        const dir = DIR_BY_NAME.get(a.direction);
        if (dir) {
          const tile = op.tiles[(y + dir.dy) * w + (x + dir.dx)];
          if (tile && tile.door === "closed") sc += 90;
        }
      }
    }
    if (sc > bestSc) {
      bestSc = sc;
      best = { act: a, state: ns };
    }
  }
  return best;
}

function runTwoPhaseTAS(provider, seed, cfg, maxTurns = MAX_TURNS) {
  let state = startRun(seed, provider).state;
  const basePolicy = cfg.policy;
  let memory = createEmptyBotMemory();
  const actions = [];
  let cacheFloor = -1;
  let cacheBfs = null;
  let cacheGoal = null;
  let floorStartTurn = 0;
  let floorVisits = new Map();

  while (state.run.terminalStatus === "ACTIVE" && actions.length < maxTurns) {
    if (state.run.depth !== cacheFloor) {
      cacheFloor = state.run.depth;
      floorStartTurn = state.run.turn;
      floorVisits = new Map();
      cacheGoal = getGoalPos(state);
      cacheBfs = bfsDistances(state, cacheGoal, true);
      if (
        cacheBfs.dist[
          state.player.position.y * cacheBfs.w + state.player.position.x
        ] >= 1e9
      ) {
        cacheBfs = bfsDistances(state, cacheGoal, false);
      }
    }
    const { x, y } = state.player.position;
    const pk = `${x},${y}`;
    floorVisits.set(pk, (floorVisits.get(pk) || 0) + 1);
    const floorTurns = state.run.turn - floorStartTurn;

    const view = createBotStateView(state, {
      policyName: basePolicy.name,
      memory,
    });
    memory = updateBotMemory(memory, view);
    const polAct = basePolicy.decide(view);

    // Phase 1: Play policy cleanly on floors < rushFromFloor (to gather XP, gear, heals)
    if (state.run.depth < cfg.rushFromFloor && polAct.kind !== "abort") {
      const res = stepRun(state, polAct, provider);
      if (!res.ok) break;
      actions.push(polAct);
      state = res.state;
      continue;
    }

    // Phase 2: Omniscient BFS-guided 1-step lookahead toward stairsDown / Hoard
    const best = chooseLookaheadStep(
      state,
      provider,
      basePolicy,
      polAct,
      cacheBfs,
      cacheGoal,
      floorVisits,
      cfg.rushWeight,
      cfg.hpDeltaWeight,
      cfg.policyBonus,
      cfg.topMoves,
      floorTurns,
      cfg.rushAfter,
    );

    if (!best) {
      if (!polAct) break;
      const res = stepRun(state, polAct, provider);
      if (!res.ok) break;
      actions.push(polAct);
      state = res.state;
    } else {
      actions.push(best.act);
      state = best.state;
    }
  }
  return summarizeResult(state, actions, { strategy: cfg.name });
}

const TAS_PORTFOLIO = [
  {
    name: "two_phase_f1_rush",
    policy: balancedPolicy,
    rushFromFloor: 1,
    rushAfter: 0,
    rushWeight: 55,
    hpDeltaWeight: 22,
    policyBonus: 10,
    topMoves: 4,
  },
  {
    name: "two_phase_f3_rush",
    policy: balancedPolicy,
    rushFromFloor: 3,
    rushAfter: 0,
    rushWeight: 55,
    hpDeltaWeight: 24,
    policyBonus: 12,
    topMoves: 4,
  },
  {
    name: "two_phase_f5_rush",
    policy: balancedPolicy,
    rushFromFloor: 5,
    rushAfter: 0,
    rushWeight: 55,
    hpDeltaWeight: 26,
    policyBonus: 14,
    topMoves: 3,
  },
  {
    name: "two_phase_f7_rush",
    policy: balancedPolicy,
    rushFromFloor: 7,
    rushAfter: 0,
    rushWeight: 55,
    hpDeltaWeight: 28,
    policyBonus: 15,
    topMoves: 3,
  },
  {
    name: "two_phase_f9_rush",
    policy: balancedPolicy,
    rushFromFloor: 9,
    rushAfter: 0,
    rushWeight: 55,
    hpDeltaWeight: 28,
    policyBonus: 15,
    topMoves: 3,
  },
  {
    name: "two_phase_f11_rush",
    policy: balancedPolicy,
    rushFromFloor: 11,
    rushAfter: 0,
    rushWeight: 58,
    hpDeltaWeight: 28,
    policyBonus: 15,
    topMoves: 3,
  },
  {
    name: "balanced_lookahead_f1",
    policy: balancedPolicy,
    rushFromFloor: 1,
    rushAfter: 20,
    rushWeight: 42,
    hpDeltaWeight: 30,
    policyBonus: 30,
    topMoves: 3,
  },
  {
    name: "cautious_lookahead_f6",
    policy: cautiousPolicy,
    rushFromFloor: 6,
    rushAfter: 0,
    rushWeight: 52,
    hpDeltaWeight: 32,
    policyBonus: 15,
    topMoves: 3,
  },
];

export function runTASPortfolio(provider, seed, maxTurns = MAX_TURNS) {
  let best = null;
  const consider = (r) => {
    if (
      !best ||
      r.score > best.score ||
      (r.score === best.score && r.turns < best.turns) ||
      (r.score === best.score && r.turns === best.turns && r.hp > best.hp)
    ) {
      best = r;
    }
  };
  for (const cfg of TAS_PORTFOLIO) {
    consider(runTwoPhaseTAS(provider, seed, cfg, maxTurns));
  }
  return best;
}

export function replayActions(provider, seed, actions) {
  let state = startRun(seed, provider).state;
  for (const act of actions) {
    if (state.run.terminalStatus !== "ACTIVE") break;
    const res = stepRun(state, act, provider);
    if (!res.ok) {
      throw new Error(`Replay step failed: ${res.error.message}`);
    }
    state = res.state;
  }
  return summarizeResult(state, actions);
}
