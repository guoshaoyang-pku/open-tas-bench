import FlatQueue from "./flatqueue_shim.mjs";
import {
  State,
  precalculateMoves,
  precalculateMinimumDistances,
  getValidMovesForRobot,
  Solver as UpstreamSolver,
} from "./game_runtime.mjs";

// Exact optimal deterministic A* using FlatQueue binary-heap shim.
// Heuristic: wall-aware minimum slide distance of target robot to target (ignoring other robots),
// which is admissible for Ricochet Robots. With g-cost tracking and pop-time goal test,
// this is guaranteed to return the shortest valid move sequence.
export function solveOptimalAStar(game, maxStates = 800000) {
  const precalc = precalculateMoves(game.board.obstacles);
  const dist = precalculateMinimumDistances(precalc, game.target);
  const targetColour = game.target.colour;

  const hOf = (state) => {
    for (const r of state.robotPositions) {
      if (r.colour === targetColour) {
        return dist[r.point.x][r.point.y];
      }
    }
    return 99;
  };

  const initialState = new State(null, game.robots, 0, null);
  const initKey = initialState.getKey(targetColour);
  const bestG = new Map();
  bestG.set(initKey, 0);

  const q = new FlatQueue();
  q.push(initialState, hOf(initialState));

  let expanded = 0;
  let timedOut = false;

  while (q.length > 0) {
    if (expanded >= maxStates) {
      timedOut = true;
      break;
    }
    const cur = q.pop();
    const curKey = cur.getKey(targetColour);
    if (cur.depth !== bestG.get(curKey)) continue;

    expanded++;
    if (cur.isSolution(game.target)) {
      const moves = cur.getSolution();
      return {
        solved: true,
        timedOut: false,
        statesExpanded: expanded,
        moves,
        actions: moves.map((m) => `${m.colour}:${m.dir}`),
      };
    }

    // Order robots deterministically: target robot first, then alphabetical colour
    const orderedRobots = cur.robotPositions.slice().sort((a, b) => {
      if (a.colour === targetColour && b.colour !== targetColour) return -1;
      if (b.colour === targetColour && a.colour !== targetColour) return 1;
      return a.colour < b.colour ? -1 : a.colour > b.colour ? 1 : 0;
    });

    for (const r of orderedRobots) {
      const validMoves = getValidMovesForRobot(r.point, cur.robotPositions, precalc);
      for (const mv of validMoves) {
        const ns = cur.nextState(r.colour, mv.point);
        const key = ns.getKey(targetColour);
        const prevG = bestG.get(key);
        if (prevG === undefined || ns.depth < prevG) {
          bestG.set(key, ns.depth);
          const f = ns.depth + hOf(ns);
          q.push(ns, f);
        }
      }
    }
  }

  return {
    solved: false,
    timedOut,
    statesExpanded: expanded,
    moves: [],
    actions: [],
  };
}

// Weaker deterministic baseline: greedy bounded DFS with strict depth cap & expansion budget.
// Prioritizes moving the target robot toward squares with smaller wall-aware distance,
// and cannot reliably solve deeper multi-robot ricochet puzzles.
export function solveBaselineGreedyDFS(game, { maxDepth = 5, maxExpansions = 12000 } = {}) {
  const precalc = precalculateMoves(game.board.obstacles);
  const dist = precalculateMinimumDistances(precalc, game.target);
  const targetColour = game.target.colour;

  const hOf = (state) => {
    for (const r of state.robotPositions) {
      if (r.colour === targetColour) {
        return dist[r.point.x][r.point.y];
      }
    }
    return 99;
  };

  const initialState = new State(null, game.robots, 0, null);
  const seenDepth = new Map();
  let expanded = 0;
  let timedOut = false;

  const stack = [initialState];
  while (stack.length > 0) {
    if (expanded >= maxExpansions) {
      timedOut = true;
      break;
    }
    const cur = stack.pop();
    if (cur.isSolution(game.target)) {
      const moves = cur.getSolution();
      return {
        solved: true,
        timedOut: false,
        statesExpanded: expanded,
        moves,
        actions: moves.map((m) => `${m.colour}:${m.dir}`),
      };
    }
    if (cur.depth >= maxDepth) continue;

    const key = cur.getKey(targetColour);
    const prev = seenDepth.get(key);
    if (prev !== undefined && prev <= cur.depth) continue;
    seenDepth.set(key, cur.depth);
    expanded++;

    const hCur = hOf(cur);
    if (cur.depth + hCur > maxDepth) continue;

    // Collect children and sort worst-first so best is popped first from DFS stack
    const children = [];
    for (const r of cur.robotPositions) {
      const validMoves = getValidMovesForRobot(r.point, cur.robotPositions, precalc);
      for (const mv of validMoves) {
        const ns = cur.nextState(r.colour, mv.point);
        const h = hOf(ns);
        if (ns.depth + h > maxDepth) continue;
        // Prefer target robot moves & smaller h; deterministic tie-break
        const isTarget = r.colour === targetColour ? 0 : 1;
        children.push({ ns, score: h * 10 + isTarget, tie: `${r.colour}:${mv.dir}` });
      }
    }
    children.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.tie < b.tie ? 1 : a.tie > b.tie ? -1 : 0;
    });
    for (const c of children) {
      stack.push(c.ns);
    }
  }

  return {
    solved: false,
    timedOut,
    statesExpanded: expanded,
    moves: [],
    actions: [],
  };
}

// Run upstream Solver (with flatqueue shim) for cross-check comparison
export function solveUpstreamCrossCheck(game, maxStates = 500000) {
  const s = new UpstreamSolver();
  return s.solve(game, maxStates);
}
