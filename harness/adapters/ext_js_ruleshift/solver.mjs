import { RuleEngine } from "./engine_bundle.mjs";
import { DIRS, cloneEngine, stateSignature, withDeterministicClock } from "./adapter.mjs";

const DELTA = {
  UP: { x: 0, y: -1 },
  DOWN: { x: 0, y: 1 },
  LEFT: { x: -1, y: 0 },
  RIGHT: { x: 1, y: 0 },
};

function manhattan(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/**
 * Admissible lower-bound heuristic for RuleShift state-space A*.
 * Considers direct Manhattan distance to exit AND shortest path through
 * any teleport object with a static linkTo destination.
 */
function admissibleHeuristic(engine) {
  if (engine.exitHidden) return 1; // must fire a rule to reveal exit
  const p = engine.playerPos;
  const ex = engine.exitPos;
  let best = manhattan(p, ex);
  for (const obj of engine.objects) {
    if (!obj.alive || !obj.linkTo) continue;
    const viaTp = manhattan(p, obj.pos) + manhattan(obj.linkTo, ex);
    if (viaTp < best) best = viaTp;
  }
  return best;
}

/**
 * Simple binary min-heap for A* search.
 */
class MinHeap {
  constructor(compareFn) {
    this.data = [];
    this.compare = compareFn;
  }
  get size() {
    return this.data.length;
  }
  push(item) {
    this.data.push(item);
    this._bubbleUp(this.data.length - 1);
  }
  pop() {
    if (this.data.length === 0) return undefined;
    const top = this.data[0];
    const last = this.data.pop();
    if (this.data.length > 0) {
      this.data[0] = last;
      this._sinkDown(0);
    }
    return top;
  }
  _bubbleUp(i) {
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.compare(this.data[i], this.data[p]) >= 0) break;
      [this.data[i], this.data[p]] = [this.data[p], this.data[i]];
      i = p;
    }
  }
  _sinkDown(i) {
    const n = this.data.length;
    while (true) {
      let smallest = i;
      const l = 2 * i + 1;
      const r = 2 * i + 2;
      if (l < n && this.compare(this.data[l], this.data[smallest]) < 0) smallest = l;
      if (r < n && this.compare(this.data[r], this.data[smallest]) < 0) smallest = r;
      if (smallest === i) break;
      [this.data[i], this.data[smallest]] = [this.data[smallest], this.data[i]];
      i = smallest;
    }
  }
}

/**
 * Static grid BFS helper used by the rule-blind baseline solver.
 * Knows only board bounds, walls, and tiles marked in `avoidKeys`.
 */
function staticBfs(level, start, goal, avoidKeys) {
  const wallKeys = new Set(
    level.objects
      .filter((o) => o.kind === "WALL")
      .map((o) => `${o.pos.x},${o.pos.y}`)
  );
  const startKey = `${start.x},${start.y}`;
  const goalKey = `${goal.x},${goal.y}`;
  const q = [{ x: start.x, y: start.y, path: [] }];
  const seen = new Set([startKey]);

  while (q.length > 0) {
    const cur = q.shift();
    if (`${cur.x},${cur.y}` === goalKey) return cur.path;
    for (const dir of DIRS) {
      const nx = cur.x + DELTA[dir].x;
      const ny = cur.y + DELTA[dir].y;
      if (nx < 0 || ny < 0 || nx >= level.width || ny >= level.height) continue;
      const k = `${nx},${ny}`;
      if (wallKeys.has(k) || avoidKeys.has(k) || seen.has(k)) continue;
      seen.add(k);
      q.push({ x: nx, y: ny, path: [...cur.path, dir] });
    }
  }
  return null;
}

/**
 * Baseline solver: Rule-blind cautious/reactive agent.
 * Plans a shortest static path avoiding unknown non-exit colored tiles
 * (does NOT know hidden rules or exploit teleporters). If blocked,
 * falls back to direct shortest static path avoiding only observed lethal tiles.
 * Records every move and respawn deterministically.
 */
export function solveBaselineRuleBlind(level, maxSteps = 200) {
  return withDeterministicClock((clock) => {
    const engine = new RuleEngine(level);
    const actions = [];
    const avoided = new Set();
    const lethal = new Set();
    let statesExplored = 0;

    // Cautious rule-blind policy: avoid all unknown colored objects initially
    for (const obj of level.objects) {
      if (obj.kind !== "PLAYER" && obj.kind !== "EXIT" && obj.kind !== "WALL") {
        avoided.add(`${obj.pos.x},${obj.pos.y}`);
      }
    }

    while (actions.length < maxSteps && engine.outcome !== "GOAL") {
      statesExplored++;
      let plan = staticBfs(level, engine.playerPos, engine.exitPos, avoided);
      if (!plan) {
        plan = staticBfs(level, engine.playerPos, engine.exitPos, lethal);
      }
      if (!plan || plan.length === 0) break;

      const dir = plan[0];
      actions.push(dir);
      clock.advance(100);
      const outcome = engine.move(dir);

      if (outcome === "DEAD") {
        lethal.add(`${engine.playerPos.x},${engine.playerPos.y}`);
        avoided.add(`${engine.playerPos.x},${engine.playerPos.y}`);
        actions.push("RESPAWN");
        clock.advance(100);
        engine.respawn();
      }
    }

    return {
      agent_id: "baseline_rule_blind",
      agent_tier: "baseline",
      solved: engine.outcome === "GOAL",
      actions,
      moves: actions.filter((a) => a !== "RESPAWN").length,
      respawns: actions.filter((a) => a === "RESPAWN").length,
      deaths: engine.deaths,
      states_explored: statesExplored,
    };
  });
}

/**
 * TAS-optimized solver: Exact rule-aware state-space A* search
 * over the real RuleEngine, minimizing total action count (moves + respawns).
 * Uses exact state signature including player position, deaths, gravity flip,
 * exit visibility, fired rules, last direction (when BACKWARDS rule exists),
 * and full object state (alive, flags, positions).
 */
export function solveTasRuleAwareAStar(level, maxStates = 60000, maxDeaths = 4) {
  return withDeterministicClock((clock) => {
    const startEngine = new RuleEngine(level);
    const startH = admissibleHeuristic(startEngine);
    const startSig = stateSignature(startEngine);

    const open = new MinHeap((a, b) => a.f - b.f || a.g - b.g || a.h - b.h);
    const bestG = new Map([[startSig, 0]]);
    open.push({ engine: startEngine, actions: [], g: 0, h: startH, f: startH });

    let statesExplored = 0;

    while (open.size > 0) {
      const node = open.pop();
      statesExplored++;
      if (statesExplored > maxStates) {
        return {
          agent_id: "tas_rule_aware_astar",
          agent_tier: "tas",
          solved: false,
          actions: [],
          moves: 0,
          respawns: 0,
          deaths: 0,
          states_explored: statesExplored,
        };
      }

      const curSig = stateSignature(node.engine);
      if (node.g > (bestG.get(curSig) ?? Infinity)) continue;

      for (const dir of DIRS) {
        clock.advance(100);
        const clone = cloneEngine(node.engine);
        const outcome = clone.move(dir);
        const nextActions = [...node.actions, dir];

        if (outcome === "GOAL") {
          return {
            agent_id: "tas_rule_aware_astar",
            agent_tier: "tas",
            solved: true,
            actions: nextActions,
            moves: nextActions.filter((a) => a !== "RESPAWN").length,
            respawns: nextActions.filter((a) => a === "RESPAWN").length,
            deaths: clone.deaths,
            states_explored: statesExplored,
          };
        }

        if (outcome === "DEAD") {
          if (clone.deaths > maxDeaths) continue;
          clone.respawn();
          nextActions.push("RESPAWN");
        }

        const nextSig = stateSignature(clone);
        const nextG = nextActions.length;
        if (nextG >= (bestG.get(nextSig) ?? Infinity)) continue;
        bestG.set(nextSig, nextG);
        const h = admissibleHeuristic(clone);
        open.push({
          engine: clone,
          actions: nextActions,
          g: nextG,
          h,
          f: nextG + h,
        });
      }
    }

    return {
      agent_id: "tas_rule_aware_astar",
      agent_tier: "tas",
      solved: false,
      actions: [],
      moves: 0,
      respawns: 0,
      deaths: 0,
      states_explored: statesExplored,
    };
  });
}

/**
 * Rule-blind greedy solver (walks shortest static path ignoring all colored tiles;
 * respawns on death and remembers observed lethal tiles).
 * Demonstrates death/respawn penalty when rules are unknown.
 */
export function solveBaselineGreedyDirect(level, maxSteps = 200) {
  return withDeterministicClock((clock) => {
    const engine = new RuleEngine(level);
    const actions = [];
    const lethal = new Set();
    let statesExplored = 0;

    while (actions.length < maxSteps && engine.outcome !== "GOAL") {
      statesExplored++;
      const plan = staticBfs(level, engine.playerPos, engine.exitPos, lethal);
      if (!plan || plan.length === 0) break;

      const dir = plan[0];
      actions.push(dir);
      clock.advance(100);
      const outcome = engine.move(dir);

      if (outcome === "DEAD") {
        lethal.add(`${engine.playerPos.x},${engine.playerPos.y}`);
        actions.push("RESPAWN");
        clock.advance(100);
        engine.respawn();
      }
    }

    return {
      agent_id: "baseline_greedy_direct",
      agent_tier: "baseline",
      solved: engine.outcome === "GOAL",
      actions,
      moves: actions.filter((a) => a !== "RESPAWN").length,
      respawns: actions.filter((a) => a === "RESPAWN").length,
      deaths: engine.deaths,
      states_explored: statesExplored,
    };
  });
}
