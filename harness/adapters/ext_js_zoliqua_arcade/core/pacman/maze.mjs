// apps/pacman/src/logic/grid.ts
function key(v) {
  return `${v.x},${v.y}`;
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
  const rows = maze.length;
  const cols = maze[0]?.length ?? 0;
  for (let y = 0; y < rows; y++) {
    if (maze[y].length !== cols) {
      throw new Error(
        `parseMaze: row ${y} has length ${maze[y].length}, expected ${cols}`
      );
    }
  }
  const walls = /* @__PURE__ */ new Set();
  const pellets = /* @__PURE__ */ new Set();
  const powerPellets = /* @__PURE__ */ new Set();
  const doorTiles = /* @__PURE__ */ new Set();
  const houseTiles = /* @__PURE__ */ new Set();
  let pacSpawn = null;
  const ghostSpawns = {};
  let tunnelRow = -1;
  for (let y = 0; y < rows; y++) {
    const line = maze[y];
    for (let x = 0; x < cols; x++) {
      const ch = line[x];
      const v = { x, y };
      switch (ch) {
        case "#":
          walls.add(key(v));
          break;
        case ".":
          pellets.add(key(v));
          break;
        case "o":
          powerPellets.add(key(v));
          break;
        case "-":
          doorTiles.add(key(v));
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
  for (let y = 0; y < rows; y++) {
    const line = maze[y];
    if (line[0] !== "#" && line[cols - 1] !== "#") {
      tunnelRow = y;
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
    walls,
    pellets,
    powerPellets,
    pacSpawn,
    ghostSpawns: completeGhostSpawns,
    doorTiles,
    houseTiles,
    tunnelRow,
    cols,
    rows
  };
}
function validateMaze(parsed) {
  const {
    walls,
    pellets,
    powerPellets,
    pacSpawn,
    ghostSpawns,
    doorTiles,
    houseTiles,
    tunnelRow,
    cols,
    rows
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
  if (tunnelRow === -1) {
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
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const nk = `${nx},${ny}`;
      if (walls.has(nk) || reachable.has(nk)) continue;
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
  for (const k of doorTiles) {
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
export {
  INITIAL_PELLET_TOTAL,
  MAZE,
  PARSED_MAZE,
  parseMaze,
  validateMaze
};
