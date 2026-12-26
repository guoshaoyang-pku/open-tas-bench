// ES module runtime adapted from johnnoel/ricochet-robots-solver (MIT, commit 438189a9c9)
// src/game/{types,Board,Game,Movement,State,Solver}.ts
// Dependencies replaced:
//   - flatqueue -> ./flatqueue_shim.mjs (deterministic binary min-heap with FIFO tie-break)
//   - performance-now -> ./perf_now_shim.mjs (returns 0 for zero clock dependency)

import FlatQueue from "./flatqueue_shim.mjs";
import now from "./perf_now_shim.mjs";

export const Colours = Object.freeze({
  RED: "red",
  YELLOW: "yellow",
  GREEN: "green",
  BLUE: "blue",
  SILVER: "silver",
  MULTI: "multi",
});

export const Directions = Object.freeze({
  N: "N",
  S: "S",
  E: "E",
  W: "W",
});

const Axes = Object.freeze({
  X: "x",
  Y: "y",
});

const Bearings = Object.freeze({
  AHEAD: 1,
  BEHIND: -1,
});

export class Movement {
  static getAvailableMoves(point, obstacles) {
    const relevantObstacles = Movement.getRelevantObstacles(point, obstacles);
    return [
      Movement.getAvailableMove(point, Axes.Y, Bearings.BEHIND, relevantObstacles), // N
      Movement.getAvailableMove(point, Axes.X, Bearings.AHEAD, relevantObstacles),  // E
      Movement.getAvailableMove(point, Axes.Y, Bearings.AHEAD, relevantObstacles),  // S
      Movement.getAvailableMove(point, Axes.X, Bearings.BEHIND, relevantObstacles), // W
    ].filter((p) => !(p.x === point.x && p.y === point.y));
  }

  static getRelevantObstacles(point, obstacles) {
    const f = { x: point.x + 0.5, y: point.y + 0.5 };
    const relevant = [];
    for (const obstacle of obstacles) {
      for (let i = 1; i < obstacle.points.length; i++) {
        const p1 = obstacle.points[i - 1];
        const p2 = obstacle.points[i];
        if (
          (f.x >= Math.min(p1.x, p2.x) && f.x <= Math.max(p1.x, p2.x)) ||
          (f.y >= Math.min(p1.y, p2.y) && f.y <= Math.max(p1.y, p2.y))
        ) {
          relevant.push({ points: [p1, p2] });
        }
      }
    }
    return relevant;
  }

  static getAvailableMove(point, axis, bearing, obstacles) {
    const f = { x: point.x + 0.5, y: point.y + 0.5 };
    const filteredObstacles = [];
    for (const obstacle of obstacles) {
      for (let i = 1; i < obstacle.points.length; i++) {
        const p1 = obstacle.points[i - 1];
        const p2 = obstacle.points[i];
        const xDiff = (p1.x - f.x) * bearing;
        const yDiff = (p1.y - f.y) * bearing;
        const xMin = Math.min(p1.x, p2.x);
        const xMax = Math.max(p1.x, p2.x);
        const yMin = Math.min(p1.y, p2.y);
        const yMax = Math.max(p1.y, p2.y);
        if (axis === Axes.X && xDiff > 0 && f.y >= yMin && f.y <= yMax) {
          filteredObstacles.push({ points: [p1, p2] });
        } else if (axis === Axes.Y && yDiff > 0 && f.x >= xMin && f.x <= xMax) {
          filteredObstacles.push({ points: [p1, p2] });
        }
      }
    }
    if (filteredObstacles.length === 0) {
      const p = bearing === Bearings.AHEAD ? 15 : 0;
      return axis === Axes.X ? { x: p, y: point.y } : { x: point.x, y: p };
    }
    filteredObstacles.sort((a, b) => {
      const ap = a.points[0][axis];
      const bp = b.points[0][axis];
      if (ap === bp) return 0;
      return bearing * (ap > bp ? 1 : -1);
    });
    const offset = bearing === Bearings.AHEAD ? -1 : 0;
    const closestObstacle = filteredObstacles[0];
    return axis === Axes.X
      ? { x: closestObstacle.points[0].x + offset, y: point.y }
      : { x: point.x, y: closestObstacle.points[0].y + offset };
  }
}

export class Board {
  constructor(obstacles = []) {
    this.obstacles = obstacles;
  }
}

export class Game {
  constructor() {
    this.target = { point: { x: 0, y: 0 }, colour: Colours.RED };
    this.robots = [];
    this.board = new Board();
  }
}

export class State {
  constructor(previous, robotPositions, depth, lastMovedRobotColour) {
    this.previous = previous;
    this.robotPositions = robotPositions.slice();
    this.depth = depth;
    this.lastMovedRobotColour = lastMovedRobotColour;
    this.robotPositions.sort((a, b) => {
      if (a.point.x !== b.point.x) return a.point.x - b.point.x;
      if (a.point.y !== b.point.y) return a.point.y - b.point.y;
      return a.colour < b.colour ? -1 : a.colour > b.colour ? 1 : 0;
    });
  }

  isSolution(target) {
    for (let i = 0; i < this.robotPositions.length; i++) {
      const r = this.robotPositions[i];
      if (r.colour === target.colour && r.point.x === target.point.x && r.point.y === target.point.y) {
        return true;
      }
    }
    return false;
  }

  nextState(colour, point) {
    const newPositions = this.robotPositions.slice();
    for (let i = 0; i < newPositions.length; i++) {
      if (newPositions[i].colour === colour) {
        newPositions[i] = { point: { x: point.x, y: point.y }, colour };
        break;
      }
    }
    return new State(this, newPositions, this.depth + 1, colour);
  }

  getKey(targetColour) {
    let targetPart = "";
    const others = [];
    for (const r of this.robotPositions) {
      if (r.colour === targetColour) {
        targetPart = `${r.colour}${r.point.x},${r.point.y}`;
      } else {
        others.push(r.point.x * 16 + r.point.y);
      }
    }
    others.sort((a, b) => a - b);
    return `${targetPart}|${others.join(",")}`;
  }

  getCanonicalPositions() {
    return this.robotPositions
      .slice()
      .sort((a, b) => (a.colour < b.colour ? -1 : a.colour > b.colour ? 1 : 0))
      .map((r) => `${r.colour}:${r.point.x},${r.point.y}`)
      .join(";");
  }

  getSolution() {
    const states = this.getSolutionStates();
    const moves = [];
    for (let i = 0; i < states.length - 1; i++) {
      const current = states[i];
      const next = states[i + 1];
      const moved = current.getMovedRobot(next);
      const curRobot = current.robotPositions.find((r) => r.colour === moved.colour);
      moves.push({
        colour: moved.colour,
        dir: moveDirection(curRobot.point, moved.point),
        start: curRobot.point,
        end: moved.point,
      });
    }
    return moves;
  }

  getPrintableSolution() {
    const states = this.getSolutionStates();
    const robotMoves = [];
    for (let i = 0; i < states.length - 1; i++) {
      robotMoves.push(states[i].getMovedRobot(states[i + 1]));
    }
    return robotMoves.map((r) => `${r.colour} to ${r.point.x}, ${r.point.y}`).join("\n");
  }

  getSolutionStates() {
    const states = [this];
    let parentState = this.previous;
    while (parentState !== null) {
      states.push(parentState);
      parentState = parentState.previous;
    }
    return states.reverse();
  }

  getMovedRobot(next) {
    for (const currentRobot of this.robotPositions) {
      for (const nextRobot of next.robotPositions) {
        if (
          nextRobot.colour === currentRobot.colour &&
          (nextRobot.point.x !== currentRobot.point.x || nextRobot.point.y !== currentRobot.point.y)
        ) {
          return nextRobot;
        }
      }
    }
    throw new Error("No robots moved between this and next state");
  }
}

export function moveDirection(start, end) {
  if (end.y < start.y) return "N";
  if (end.y > start.y) return "S";
  if (end.x > start.x) return "E";
  if (end.x < start.x) return "W";
  return "";
}

export function buildObstaclesFromJSON(boardArrays) {
  return boardArrays.map((poly) => ({
    points: poly.map(([x, y]) => ({ x, y })),
  }));
}

export function precalculateMoves(obstacles) {
  const moves = Array.from({ length: 16 }, () => new Array(16));
  for (let x = 0; x < 16; x++) {
    for (let y = 0; y < 16; y++) {
      moves[x][y] = Movement.getAvailableMoves({ x, y }, obstacles);
    }
  }
  return moves;
}

// Compute wall-aware minimum move distance to target (ignoring other robots).
// Admissible lower bound for target robot distance.
export function precalculateMinimumDistances(precalcMoves, target) {
  const dist = Array.from({ length: 16 }, () => new Int16Array(16).fill(99));
  dist[target.point.x][target.point.y] = 0;
  let frontier = [{ x: target.point.x, y: target.point.y }];
  let depth = 1;
  while (frontier.length > 0) {
    const next = [];
    for (const pos of frontier) {
      const moves = precalcMoves[pos.x][pos.y];
      for (const mv of moves) {
        const x1 = Math.min(pos.x, mv.x);
        const x2 = Math.max(pos.x, mv.x);
        const y1 = Math.min(pos.y, mv.y);
        const y2 = Math.max(pos.y, mv.y);
        for (let x = x1; x <= x2; x++) {
          if (dist[x][pos.y] > depth) {
            dist[x][pos.y] = depth;
            next.push({ x, y: pos.y });
          }
        }
        for (let y = y1; y <= y2; y++) {
          if (dist[pos.x][y] > depth) {
            dist[pos.x][y] = depth;
            next.push({ x: pos.x, y });
          }
        }
      }
    }
    depth++;
    frontier = next;
  }
  return dist;
}

export function getValidSlide(point, dir, robots, precalcMoves) {
  const candidates = precalcMoves[point.x][point.y];
  const targetCand = candidates.find((c) => moveDirection(point, c) === dir);
  if (!targetCand) return { x: point.x, y: point.y };
  let moveX = targetCand.x;
  let moveY = targetCand.y;
  const xDelta = moveX - point.x;
  const yDelta = moveY - point.y;
  for (const r of robots) {
    if (r.point.x === point.x && r.point.y === point.y) continue;
    if (xDelta !== 0) {
      if (r.point.y !== point.y) continue;
      if (r.point.x >= Math.min(moveX, point.x) && r.point.x <= Math.max(moveX, point.x)) {
        moveX = r.point.x + (xDelta > 0 ? -1 : 1);
      }
    } else {
      if (r.point.x !== point.x) continue;
      if (r.point.y >= Math.min(moveY, point.y) && r.point.y <= Math.max(moveY, point.y)) {
        moveY = r.point.y + (yDelta > 0 ? -1 : 1);
      }
    }
  }
  return { x: moveX, y: moveY };
}

export function getValidMovesForRobot(point, robots, precalcMoves) {
  const moves = [];
  for (const dir of ["N", "E", "S", "W"]) {
    const dest = getValidSlide(point, dir, robots, precalcMoves);
    if (dest.x !== point.x || dest.y !== point.y) {
      moves.push({ dir, point: dest });
    }
  }
  return moves;
}

// Upstream Solver class using FlatQueue binary-heap shim and zero-clock shim
export class Solver {
  constructor() {
    this.precalculatedMoves = {};
    this.precalculatedDistances = {};
    this.statesVisited = 0;
  }

  solve(game, maxStates = 500000) {
    const sol = {
      precalculationDuration: null,
      searchDuration: null,
      statesVisited: 0,
      moves: [],
      solution: null,
      timedOut: false,
    };

    const precalcStart = now();
    this.precalculatedMoves = precalculateMoves(game.board.obstacles);
    this.precalculatedDistances = precalculateMinimumDistances(this.precalculatedMoves, game.target);
    sol.precalculationDuration = now() - precalcStart;

    const initialState = new State(null, game.robots, 0, null);
    const searchStart = now();
    const res = this.search(initialState, game.target, maxStates);
    sol.statesVisited = this.statesVisited;
    sol.searchDuration = now() - searchStart;
    sol.timedOut = res.timedOut;

    if (res.state !== null) {
      sol.moves = res.state.getSolution();
      sol.solution = res.state.getPrintableSolution();
    }
    return sol;
  }

  search(initialState, target, maxStates) {
    this.statesVisited = 0;
    const seenStates = new Set();
    const q = new FlatQueue();
    q.push(initialState, 0);
    seenStates.add(initialState.getKey(target.colour));

    while (q.length > 0) {
      if (this.statesVisited >= maxStates) {
        return { state: null, timedOut: true };
      }
      this.statesVisited++;
      const cur = q.pop();
      if (cur.isSolution(target)) {
        return { state: cur, timedOut: false };
      }
      const nextStates = this.getNextStates(cur, target.colour);
      for (const ns of nextStates) {
        const key = ns.getKey(target.colour);
        if (seenStates.has(key)) continue;
        seenStates.add(key);
        let bestimate = 99;
        for (const r of ns.robotPositions) {
          const d = this.precalculatedDistances[r.point.x][r.point.y];
          if (d < bestimate) bestimate = d;
        }
        const priority = (ns.depth + bestimate) * 10;
        q.push(ns, priority);
      }
    }
    return { state: null, timedOut: false };
  }

  getNextStates(state, targetColour) {
    const nextStates = [];
    for (const r of state.robotPositions) {
      const moves = getValidMovesForRobot(r.point, state.robotPositions, this.precalculatedMoves);
      for (const mv of moves) {
        const ns = state.nextState(r.colour, mv.point);
        if (r.colour === targetColour) {
          nextStates.unshift(ns);
        } else {
          nextStates.push(ns);
        }
      }
    }
    return nextStates;
  }
}

// Replay verifier: simulates an action array ["blue:S", "red:E", ...] on exact board physics
export function replayActions(game, actions) {
  const precalc = precalculateMoves(game.board.obstacles);
  let robots = game.robots
    .map((r) => ({ colour: r.colour, point: { x: r.point.x, y: r.point.y } }))
    .sort((a, b) => (a.colour < b.colour ? -1 : a.colour > b.colour ? 1 : 0));

  const trace = [
    robots.map((r) => `${r.colour}:${r.point.x},${r.point.y}`).join(";"),
  ];
  let valid = true;
  let invalidAt = -1;

  for (let i = 0; i < actions.length; i++) {
    const [colour, dir] = actions[i].split(":");
    const idx = robots.findIndex((r) => r.colour === colour);
    if (idx < 0 || !["N", "E", "S", "W"].includes(dir)) {
      valid = false;
      invalidAt = i;
      break;
    }
    const dest = getValidSlide(robots[idx].point, dir, robots, precalc);
    if (dest.x === robots[idx].point.x && dest.y === robots[idx].point.y) {
      valid = false;
      invalidAt = i;
      break;
    }
    robots[idx] = { colour, point: dest };
    trace.push(robots.map((r) => `${r.colour}:${r.point.x},${r.point.y}`).join(";"));
  }

  const targetRobot = robots.find((r) => r.colour === game.target.colour);
  const solved =
    valid &&
    !!targetRobot &&
    targetRobot.point.x === game.target.point.x &&
    targetRobot.point.y === game.target.point.y;

  return { valid, invalidAt, solved, trace, finalRobots: robots };
}
