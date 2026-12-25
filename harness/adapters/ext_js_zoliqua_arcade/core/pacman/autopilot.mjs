// apps/pacman/src/logic/constants.ts
var TICK_MS = 150;
var POINTS = {
  pellet: 10,
  power: 50,
  ghostChain: [200, 400, 800, 1600]
};
var secs = (s) => Math.round(s * 1e3 / TICK_MS);
var SCATTER_CHASE = [
  { mode: "scatter", ticks: secs(7) },
  { mode: "chase", ticks: secs(20) },
  { mode: "scatter", ticks: secs(7) },
  { mode: "chase", ticks: secs(20) },
  { mode: "scatter", ticks: secs(5) },
  { mode: "chase", ticks: secs(20) },
  { mode: "scatter", ticks: secs(5) },
  { mode: "chase", ticks: 1e9 }
];
var SCATTER_CORNERS = {
  blinky: { x: 25, y: -2 },
  // top-right
  pinky: { x: 2, y: -2 },
  // top-left
  inky: { x: 27, y: 31 },
  // bottom-right
  clyde: { x: 0, y: 31 }
  // bottom-left
};
var HOUSE_DOT_LIMITS = {
  blinky: 0,
  pinky: 0,
  inky: 30,
  clyde: 60
};
var HOUSE_DOOR_ROW = 12;
var HOUSE_EXIT = { x: 13, y: 11 };
function frightenedTicks(level) {
  const base = Math.round(6e3 / TICK_MS);
  const perLevel = Math.round(500 / TICK_MS);
  const floor = Math.round(1e3 / TICK_MS);
  const ticks = base - perLevel * Math.max(0, level - 1);
  return Math.max(floor, ticks);
}
var FRIGHTENED_FLASH_TICKS = Math.round(2e3 / TICK_MS);
var DYING_PAUSE_TICKS = Math.round(1e3 / TICK_MS);
var LEVELCLEAR_PAUSE_TICKS = Math.round(1e3 / TICK_MS);

// apps/pacman/src/logic/grid.ts
function key(v) {
  return `${v.x},${v.y}`;
}
function inBounds(v, cols2, rows2) {
  return v.x >= 0 && v.x < cols2 && v.y >= 0 && v.y < rows2;
}
function isWall(v, walls2) {
  return walls2.has(key(v));
}
function neighbour(pos, dir) {
  switch (dir) {
    case "UP":
      return { x: pos.x, y: pos.y - 1 };
    case "DOWN":
      return { x: pos.x, y: pos.y + 1 };
    case "LEFT":
      return { x: pos.x - 1, y: pos.y };
    case "RIGHT":
      return { x: pos.x + 1, y: pos.y };
    case "NONE":
      return { x: pos.x, y: pos.y };
  }
}
function tunnelWrap(v, tunnelRow2, cols2) {
  if (v.y !== tunnelRow2) return v;
  if (v.x < 0) return { x: cols2 - 1, y: v.y };
  if (v.x >= cols2) return { x: 0, y: v.y };
  return v;
}

// apps/pacman/src/logic/maze.ts
var MAZE = [
  "############################",
  "#............##............#",
  "#.####.#####.##.#####.####.#",
  "#o####.#####.##.#####.####o#",
  "#.####.#####.##.#####.####.#",
  "#..........................#",
  "#.####.##.########.##.####.#",
  "#.####.##.########.##.####.#",
  "#......##....##....##......#",
  "######.##### ## #####.######",
  "######.##### ## #####.######",
  "######.##    b     ##.######",
  // row 11 — Blinky spawn / HOUSE_EXIT (x=13,y=11)
  "######.## ###--### ##.######",
  // row 12 — ghost-house door ('-') / HOUSE_DOOR_ROW=12
  "######.## # p n c# ##.######",
  // row 13 — ghost-house interior spawns
  "          #      #          ",
  "######.## #      # ##.######",
  "######.## ######## ##.######",
  "######.##          ##.######",
  "######.## ######## ##.######",
  "#............##............#",
  "#.####.#####.##.#####.####.#",
  "#.####.#####.##.#####.####.#",
  "#o..##.......P .......##..o#",
  "###.##.##.########.##.##.###",
  "###.##.##.########.##.##.###",
  "#......##....##....##......#",
  "#.##########.##.##########.#",
  "#.##########.##.##########.#",
  "#..........................#",
  "#..........................#",
  "############################"
];
var GHOST_SPAWN_CHARS = {
  // Letters were picked to avoid clashing with pellet ('.') / power ('o') chars:
  //   b -> blinky, p -> pinky, c -> clyde all match the ghost initial.
  //   n -> inky is the odd one out: 'i' is too easy to confuse with the
  //   pellet/wall noise and reads poorly in a monospace grid, so the second
  //   letter of "inky" ('n') is used instead.
  b: "blinky",
  p: "pinky",
  n: "inky",
  c: "clyde"
};
function parseMaze(maze = MAZE) {
  const rows2 = maze.length;
  const cols2 = maze[0]?.length ?? 0;
  for (let y = 0; y < rows2; y++) {
    if (maze[y].length !== cols2) {
      throw new Error(
        `parseMaze: row ${y} has length ${maze[y].length}, expected ${cols2}`
      );
    }
  }
  const walls2 = /* @__PURE__ */ new Set();
  const pellets = /* @__PURE__ */ new Set();
  const powerPellets = /* @__PURE__ */ new Set();
  const doorTiles2 = /* @__PURE__ */ new Set();
  const houseTiles = /* @__PURE__ */ new Set();
  let pacSpawn = null;
  const ghostSpawns = {};
  let tunnelRow2 = -1;
  for (let y = 0; y < rows2; y++) {
    const line = maze[y];
    for (let x = 0; x < cols2; x++) {
      const ch = line[x];
      const v = { x, y };
      switch (ch) {
        case "#":
          walls2.add(key(v));
          break;
        case ".":
          pellets.add(key(v));
          break;
        case "o":
          powerPellets.add(key(v));
          break;
        case "-":
          doorTiles2.add(key(v));
          break;
        case "P":
          pacSpawn = v;
          break;
        case " ":
          break;
        default: {
          const ghost = GHOST_SPAWN_CHARS[ch];
          if (ghost) {
            ghostSpawns[ghost] = v;
            if (ghost !== "blinky") {
              houseTiles.add(key(v));
            }
          }
          break;
        }
      }
    }
  }
  for (let y = 0; y < rows2; y++) {
    const line = maze[y];
    if (line[0] !== "#" && line[cols2 - 1] !== "#") {
      tunnelRow2 = y;
      break;
    }
  }
  if (!pacSpawn) {
    throw new Error("parseMaze: no Pac-Man spawn (P) found in MAZE");
  }
  const completeGhostSpawns = {
    blinky: ghostSpawns.blinky ?? { x: -1, y: -1 },
    pinky: ghostSpawns.pinky ?? { x: -1, y: -1 },
    inky: ghostSpawns.inky ?? { x: -1, y: -1 },
    clyde: ghostSpawns.clyde ?? { x: -1, y: -1 }
  };
  return {
    walls: walls2,
    pellets,
    powerPellets,
    pacSpawn,
    ghostSpawns: completeGhostSpawns,
    doorTiles: doorTiles2,
    houseTiles,
    tunnelRow: tunnelRow2,
    cols: cols2,
    rows: rows2
  };
}
function validateMaze(parsed) {
  const {
    walls: walls2,
    pellets,
    powerPellets,
    pacSpawn,
    ghostSpawns,
    doorTiles: doorTiles2,
    houseTiles,
    tunnelRow: tunnelRow2,
    cols: cols2,
    rows: rows2
  } = parsed;
  if (powerPellets.size !== 4) {
    throw new Error(
      `validateMaze: expected exactly 4 power pellets, found ${powerPellets.size}`
    );
  }
  const ghostSpawnVecs = Object.values(ghostSpawns).filter(
    (v) => v.x >= 0 && v.y >= 0
  );
  if (ghostSpawnVecs.length !== 4) {
    throw new Error(
      `validateMaze: expected exactly 4 ghost spawns, found ${ghostSpawnVecs.length}`
    );
  }
  if (tunnelRow2 === -1) {
    throw new Error(
      "validateMaze: no tunnel row found (no row with both edge tiles walkable)"
    );
  }
  const reachable = /* @__PURE__ */ new Set();
  const stack = [pacSpawn];
  reachable.add(key(pacSpawn));
  const steps = [
    { x: 0, y: -1 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
    { x: 1, y: 0 }
  ];
  while (stack.length > 0) {
    const cur = stack.pop();
    for (const s of steps) {
      const nx = cur.x + s.x;
      const ny = cur.y + s.y;
      if (nx < 0 || nx >= cols2 || ny < 0 || ny >= rows2) continue;
      const nk = `${nx},${ny}`;
      if (walls2.has(nk) || reachable.has(nk)) continue;
      reachable.add(nk);
      stack.push({ x: nx, y: ny });
    }
  }
  const unreachable = [];
  for (const k of pellets) {
    if (!reachable.has(k)) unreachable.push(`pellet@${k}`);
  }
  for (const k of powerPellets) {
    if (!reachable.has(k)) unreachable.push(`power@${k}`);
  }
  for (const v of ghostSpawnVecs) {
    if (!reachable.has(key(v))) unreachable.push(`ghost@${key(v)}`);
  }
  for (const k of doorTiles2) {
    if (!reachable.has(k)) unreachable.push(`door@${k}`);
  }
  for (const k of houseTiles) {
    if (!reachable.has(k)) unreachable.push(`house@${k}`);
  }
  if (unreachable.length > 0) {
    throw new Error(
      `validateMaze: ${unreachable.length} tile(s) unreachable from Pac-Man spawn: ${unreachable.join(", ")}`
    );
  }
}
var PARSED_MAZE = parseMaze();
validateMaze(PARSED_MAZE);
var INITIAL_PELLET_TOTAL = PARSED_MAZE.pellets.size + PARSED_MAZE.powerPellets.size;

// apps/pacman/src/logic/movement.ts
function stepWithWrap(pos, dir, tunnelRow2, cols2) {
  if (dir === "NONE") return pos;
  return tunnelWrap(neighbour(pos, dir), tunnelRow2, cols2);
}
function canMove(pos, dir, walls2, cols2, rows2, tunnelRow2) {
  if (dir === "NONE") return false;
  const next = stepWithWrap(pos, dir, tunnelRow2, cols2);
  return inBounds(next, cols2, rows2) && !isWall(next, walls2);
}

// apps/pacman/src/logic/ghosts.ts
function globalMode(phaseIndex) {
  const i = Math.min(phaseIndex, SCATTER_CHASE.length - 1);
  return SCATTER_CHASE[i].mode;
}
function reverse(dir) {
  switch (dir) {
    case "UP":
      return "DOWN";
    case "DOWN":
      return "UP";
    case "LEFT":
      return "RIGHT";
    case "RIGHT":
      return "LEFT";
    case "NONE":
      return "NONE";
  }
}
function dist2(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}
function ahead(pos, dir, n) {
  let v = pos;
  for (let i = 0; i < n; i++) v = neighbour(v, dir);
  return v;
}
function targetTile(ghost, state) {
  if (ghost.mode === "eaten") {
    return HOUSE_EXIT;
  }
  if (ghost.mode === "frightened") {
    return ghost.pos;
  }
  if (globalMode(state.phaseIndex) === "scatter") {
    return SCATTER_CORNERS[ghost.name];
  }
  const pac = state.pacman;
  switch (ghost.name) {
    case "blinky":
      return pac.pos;
    case "pinky":
      return pac.dir === "NONE" ? pac.pos : ahead(pac.pos, pac.dir, 4);
    case "inky": {
      const pivot = pac.dir === "NONE" ? pac.pos : ahead(pac.pos, pac.dir, 2);
      const blinky = state.ghosts.find((g) => g.name === "blinky");
      const bp = blinky ? blinky.pos : pac.pos;
      return { x: 2 * pivot.x - bp.x, y: 2 * pivot.y - bp.y };
    }
    case "clyde": {
      return dist2(ghost.pos, pac.pos) >= 8 * 8 ? pac.pos : SCATTER_CORNERS.clyde;
    }
  }
}
var CANDIDATE_DIRS = ["UP", "LEFT", "DOWN", "RIGHT"];
function chooseDir(ghost, target, allowReverse = false) {
  const { walls: walls2, cols: cols2, rows: rows2, tunnelRow: tunnelRow2 } = PARSED_MAZE;
  const banned = allowReverse ? "NONE" : reverse(ghost.dir);
  let best = "NONE";
  let bestD2 = Infinity;
  for (const dir of CANDIDATE_DIRS) {
    if (dir === banned) continue;
    if (!canMove(ghost.pos, dir, walls2, cols2, rows2, tunnelRow2)) continue;
    const next = stepWithWrap(ghost.pos, dir, tunnelRow2, cols2);
    const d2 = dist2(next, target);
    if (d2 < bestD2) {
      bestD2 = d2;
      best = dir;
    }
  }
  if (best !== "NONE") return best;
  const rev = reverse(ghost.dir);
  if (rev !== "NONE" && canMove(ghost.pos, rev, walls2, cols2, rows2, tunnelRow2)) {
    return rev;
  }
  return "NONE";
}
var GHOST_INDEX = {
  blinky: 0,
  pinky: 1,
  inky: 2,
  clyde: 3
};
function frightenedDir(ghost, frightenedTimer) {
  const { walls: walls2, cols: cols2, rows: rows2, tunnelRow: tunnelRow2 } = PARSED_MAZE;
  const banned = reverse(ghost.dir);
  const legal = [];
  for (const dir of CANDIDATE_DIRS) {
    if (dir === banned) continue;
    if (canMove(ghost.pos, dir, walls2, cols2, rows2, tunnelRow2)) legal.push(dir);
  }
  if (legal.length === 0) {
    const rev = reverse(ghost.dir);
    if (rev !== "NONE" && canMove(ghost.pos, rev, walls2, cols2, rows2, tunnelRow2)) {
      return rev;
    }
    return "NONE";
  }
  let h = (GHOST_INDEX[ghost.name] + 1) * 374761393;
  h = (h ^ ghost.pos.x * 668265263) >>> 0;
  h = (h ^ ghost.pos.y * 2246822519) >>> 0;
  h = (h ^ frightenedTimer * 3266489917) >>> 0;
  h = (h ^ h >>> 15) >>> 0;
  const idx = h % legal.length;
  return legal[idx];
}
function pelletsEaten(state) {
  return INITIAL_PELLET_TOTAL - (state.pellets.size + state.powerPellets.size);
}
function advanceGhost(ghost, state) {
  const { tunnelRow: tunnelRow2, cols: cols2 } = PARSED_MAZE;
  if (ghost.mode === "eaten") {
    if (ghost.pos.x === HOUSE_EXIT.x && ghost.pos.y === HOUSE_EXIT.y) {
      const spawn = PARSED_MAZE.ghostSpawns[ghost.name];
      return {
        ...ghost,
        pos: spawn,
        dir: "NONE",
        mode: globalMode(state.phaseIndex),
        inHouse: true
      };
    }
    const dir2 = chooseDir(ghost, HOUSE_EXIT, true);
    const pos2 = stepWithWrap(ghost.pos, dir2, tunnelRow2, cols2);
    return { ...ghost, pos: pos2, dir: dir2 };
  }
  if (ghost.mode === "frightened" && !ghost.inHouse) {
    if (state.frightenedTimer % 2 !== 0) {
      return ghost;
    }
    const dir2 = frightenedDir(ghost, state.frightenedTimer);
    const pos2 = stepWithWrap(ghost.pos, dir2, tunnelRow2, cols2);
    return { ...ghost, pos: pos2, dir: dir2 };
  }
  if (ghost.inHouse) {
    const gateMet = pelletsEaten(state) >= HOUSE_DOT_LIMITS[ghost.name];
    if (!gateMet) {
      return ghost;
    }
    const dir2 = chooseDir(ghost, HOUSE_EXIT, true);
    const pos2 = stepWithWrap(ghost.pos, dir2, tunnelRow2, cols2);
    const inHouse = pos2.y >= HOUSE_DOOR_ROW;
    return { ...ghost, pos: pos2, dir: dir2, inHouse };
  }
  const target = targetTile(ghost, state);
  const dir = chooseDir(ghost, target, false);
  const pos = stepWithWrap(ghost.pos, dir, tunnelRow2, cols2);
  return { ...ghost, pos, dir };
}

// apps/pacman/src/logic/pacman.ts
function pacCanMove(pos, dir, walls2, cols2, rows2, tunnelRow2, blockedTiles) {
  if (!canMove(pos, dir, walls2, cols2, rows2, tunnelRow2)) return false;
  const next = stepWithWrap(pos, dir, tunnelRow2, cols2);
  return !blockedTiles.has(key(next));
}
function nextPacman(pacman, walls2, cols2, rows2, tunnelRow2, blockedTiles = /* @__PURE__ */ new Set()) {
  let dir = pacman.dir;
  const nextDir = pacman.nextDir;
  if (nextDir !== "NONE" && pacCanMove(pacman.pos, nextDir, walls2, cols2, rows2, tunnelRow2, blockedTiles)) {
    dir = nextDir;
  }
  if (pacCanMove(pacman.pos, dir, walls2, cols2, rows2, tunnelRow2, blockedTiles)) {
    return {
      pos: stepWithWrap(pacman.pos, dir, tunnelRow2, cols2),
      dir,
      nextDir
    };
  }
  return { pos: pacman.pos, dir, nextDir };
}

// apps/pacman/src/logic/scoring.ts
function pelletPoints() {
  return POINTS.pellet;
}
function powerPelletPoints() {
  return POINTS.power;
}
function ghostChainPoints(chainIndex) {
  const table = POINTS.ghostChain;
  const i = Math.min(chainIndex, table.length - 1);
  return table[i];
}

// apps/pacman/src/logic/game.ts
function createGhosts() {
  const { ghostSpawns } = PARSED_MAZE;
  return [
    {
      name: "blinky",
      pos: ghostSpawns.blinky,
      dir: "LEFT",
      mode: "scatter",
      inHouse: false,
      dotCounter: 0
    },
    {
      name: "pinky",
      pos: ghostSpawns.pinky,
      dir: "NONE",
      mode: "scatter",
      inHouse: true,
      dotCounter: 0
    },
    {
      name: "inky",
      pos: ghostSpawns.inky,
      dir: "NONE",
      mode: "scatter",
      inHouse: true,
      dotCounter: 0
    },
    {
      name: "clyde",
      pos: ghostSpawns.clyde,
      dir: "NONE",
      mode: "scatter",
      inHouse: true,
      dotCounter: 0
    }
  ];
}
function resetEntities(state) {
  const { pacSpawn } = PARSED_MAZE;
  return {
    ...state,
    pacman: { pos: pacSpawn, dir: "NONE", nextDir: "NONE" },
    ghosts: createGhosts(),
    phaseIndex: 0,
    phaseTimer: SCATTER_CHASE[0].ticks,
    frightenedTimer: 0,
    ghostChain: 0
  };
}
function sameTile(a, b) {
  return a.x === b.x && a.y === b.y;
}
function advanceGame(state) {
  if (state.status === "dying") {
    return advanceDying(state);
  }
  if (state.status === "levelClear") {
    return advanceLevelClear(state);
  }
  if (state.status !== "running") {
    return state;
  }
  const { walls: walls2, cols: cols2, rows: rows2, tunnelRow: tunnelRow2, doorTiles: doorTiles2 } = PARSED_MAZE;
  const pacPrev = state.pacman.pos;
  const pacman = nextPacman(
    state.pacman,
    walls2,
    cols2,
    rows2,
    tunnelRow2,
    doorTiles2
  );
  const tileKey = key(pacman.pos);
  let { pellets, powerPellets, score, frightenedTimer, ghostChain } = state;
  let ghosts = state.ghosts;
  let atePower = false;
  if (pellets.has(tileKey)) {
    pellets = new Set(pellets);
    pellets.delete(tileKey);
    score = score + pelletPoints();
  } else if (powerPellets.has(tileKey)) {
    powerPellets = new Set(powerPellets);
    powerPellets.delete(tileKey);
    score = score + powerPelletPoints();
    atePower = true;
  }
  if (atePower) {
    frightenedTimer = frightenedTicks(state.level);
    ghostChain = 0;
    ghosts = ghosts.map(
      (g) => !g.inHouse && g.mode !== "eaten" ? { ...g, mode: "frightened", dir: reverse(g.dir) } : g
    );
  }
  let phaseIndex = state.phaseIndex;
  let phaseTimer = state.phaseTimer - 1;
  let forceReverse = false;
  if (phaseTimer <= 0) {
    if (phaseIndex < SCATTER_CHASE.length - 1) {
      phaseIndex = phaseIndex + 1;
      forceReverse = true;
    }
    phaseTimer = SCATTER_CHASE[phaseIndex].ticks;
  }
  const mode = globalMode(phaseIndex);
  if (frightenedTimer > 0) {
    frightenedTimer = frightenedTimer - 1;
    if (frightenedTimer === 0) {
      ghosts = ghosts.map(
        (g) => g.mode === "frightened" ? { ...g, mode } : g
      );
    }
  }
  const stateForGhosts = {
    ...state,
    pacman,
    pellets,
    powerPellets,
    phaseIndex,
    frightenedTimer
  };
  const ghostPositionsBefore = ghosts;
  ghosts = ghosts.map((g) => {
    const base = forceReverse && !g.inHouse && (g.mode === "scatter" || g.mode === "chase") ? { ...g, dir: reverse(g.dir) } : g;
    const moved = advanceGhost(base, stateForGhosts);
    return !moved.inHouse && (moved.mode === "scatter" || moved.mode === "chase") ? { ...moved, mode } : moved;
  });
  let collidedFatal = false;
  for (let i = 0; i < ghosts.length; i++) {
    const ghostPrev = ghostPositionsBefore[i].pos;
    const ghostNew = ghosts[i].pos;
    const hit = sameTile(ghostNew, pacman.pos) || sameTile(ghostPrev, pacman.pos) && sameTile(ghostNew, pacPrev);
    if (!hit) continue;
    const g = ghosts[i];
    if (g.mode === "frightened") {
      score = score + ghostChainPoints(ghostChain);
      ghostChain = Math.min(ghostChain + 1, 3);
      ghosts = ghosts.map(
        (gg, j) => j === i ? { ...gg, mode: "eaten" } : gg
      );
    } else if (g.mode === "eaten") {
    } else {
      collidedFatal = true;
      break;
    }
  }
  let status = state.status;
  let transitionTimer = state.transitionTimer;
  if (pellets.size === 0 && powerPellets.size === 0) {
    status = "levelClear";
    transitionTimer = LEVELCLEAR_PAUSE_TICKS;
  } else if (collidedFatal) {
    status = "dying";
    transitionTimer = DYING_PAUSE_TICKS;
  }
  return {
    ...state,
    pacman,
    ghosts,
    pellets,
    powerPellets,
    score,
    phaseIndex,
    phaseTimer,
    frightenedTimer,
    ghostChain,
    transitionTimer,
    status
  };
}
function advanceDying(state) {
  const transitionTimer = state.transitionTimer - 1;
  if (transitionTimer > 0) {
    return { ...state, transitionTimer };
  }
  const newLives = state.lives - 1;
  if (newLives <= 0) {
    return { ...state, lives: 0, transitionTimer: 0, status: "gameOver" };
  }
  return {
    ...resetEntities(state),
    lives: newLives,
    transitionTimer: 0,
    status: "running"
  };
}
function advanceLevelClear(state) {
  const transitionTimer = state.transitionTimer - 1;
  if (transitionTimer > 0) {
    return { ...state, transitionTimer };
  }
  const { pellets, powerPellets } = PARSED_MAZE;
  return {
    ...resetEntities(state),
    level: state.level + 1,
    pellets: new Set(pellets),
    powerPellets: new Set(powerPellets),
    transitionTimer: 0,
    status: "running"
  };
}

// apps/pacman/src/logic/autopilot.ts
var DIRS = ["UP", "LEFT", "DOWN", "RIGHT"];
var DANGER_RADIUS = 2;
var HUNT_MIN_TICKS = 8;
var HUNT_MAX_STEPS = 14;
var { walls, cols, rows, tunnelRow, doorTiles } = PARSED_MAZE;
function legalMoves(pos) {
  const out = [];
  for (const dir of DIRS) {
    if (!pacCanMove(pos, dir, walls, cols, rows, tunnelRow, doorTiles)) continue;
    out.push({ dir, next: stepWithWrap(pos, dir, tunnelRow, cols) });
  }
  return out;
}
var isLive = (g) => g.mode === "scatter" || g.mode === "chase";
function manhattan(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}
function dangerTiles(state) {
  const danger = /* @__PURE__ */ new Set();
  for (const g of state.ghosts) {
    if (!isLive(g)) continue;
    for (let dy = -DANGER_RADIUS; dy <= DANGER_RADIUS; dy++) {
      for (let dx = -DANGER_RADIUS; dx <= DANGER_RADIUS; dx++) {
        if (Math.abs(dx) + Math.abs(dy) > DANGER_RADIUS) continue;
        danger.add(key({ x: g.pos.x + dx, y: g.pos.y + dy }));
      }
    }
  }
  return danger;
}
function bfsFirstStep(start, isGoal, danger, maxSteps = Infinity) {
  const seen = /* @__PURE__ */ new Set([key(start)]);
  let frontier = [];
  for (const { dir, next } of legalMoves(start)) {
    const k = key(next);
    if (danger.has(k) || seen.has(k)) continue;
    if (isGoal(k)) return dir;
    seen.add(k);
    frontier.push({ pos: next, first: dir });
  }
  for (let depth = 2; frontier.length > 0 && depth <= maxSteps; depth++) {
    const nextFrontier = [];
    for (const { pos, first } of frontier) {
      for (const { next } of legalMoves(pos)) {
        const k = key(next);
        if (danger.has(k) || seen.has(k)) continue;
        if (isGoal(k)) return first;
        seen.add(k);
        nextFrontier.push({ pos: next, first });
      }
    }
    frontier = nextFrontier;
  }
  return null;
}
function escapeMove(state) {
  const live = state.ghosts.filter(isLive);
  let best = state.pacman.dir;
  let bestScore = -Infinity;
  for (const { dir, next } of legalMoves(state.pacman.pos)) {
    const nearest = live.reduce((m, g) => Math.min(m, manhattan(next, g.pos)), Infinity);
    if (nearest > bestScore) {
      bestScore = nearest;
      best = dir;
    }
  }
  return best;
}
function chooseDirection(state) {
  const start = state.pacman.pos;
  const danger = dangerTiles(state);
  if (state.frightenedTimer >= HUNT_MIN_TICKS) {
    const prey = new Set(
      state.ghosts.filter((g) => g.mode === "frightened" && !g.inHouse).map((g) => key(g.pos))
    );
    if (prey.size > 0) {
      const hunt = bfsFirstStep(start, (k) => prey.has(k), danger, HUNT_MAX_STEPS);
      if (hunt) return hunt;
    }
  }
  const food = bfsFirstStep(
    start,
    (k) => state.pellets.has(k) || state.powerPellets.has(k),
    danger
  );
  if (food) return food;
  return escapeMove(state);
}
function demoStep(prev) {
  if (prev.status === "running") {
    return advanceGame({ ...prev, pacman: { ...prev.pacman, nextDir: chooseDirection(prev) } });
  }
  return advanceGame(prev);
}
export {
  DANGER_RADIUS,
  chooseDirection,
  dangerTiles,
  demoStep
};
