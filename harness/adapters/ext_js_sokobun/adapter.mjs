import crypto from "node:crypto";

export const UPSTREAM_REPO = "MewesK/sokobun";
export const UPSTREAM_COMMIT_FULL = "5962930bbbd5e400bb212df788389d1718d5fe44";
export const UPSTREAM_COMMIT_SHORT = "5962930bbb";
export const UPSTREAM_LICENSE = "MIT";
export const UPSTREAM_SHIM_DESC =
  "Headless Node 22 shim faithfully replicating MewesK/sokobun LevelParser (floor flood-fill, wall removal, trim, border) and Level.controlDirection/update rules without browser DOM/canvas/webpack";
export const METRIC_LABEL =
  "Move-optimal score (10000 - total_moves when solved; higher is better)";

/** Exact upstream TileType enum from src/engine/tile/Tile.ts */
export const TileType = Object.freeze({
  Undefined: -1,
  Wall: 0,
  Floor: 1,
  Void: 2,
  Water: 3,
});

/** Four directions: [dx, dy, actionChar] */
export const DIRS = Object.freeze([
  [0, -1, "U"],
  [0, 1, "D"],
  [-1, 0, "L"],
  [1, 0, "R"],
]);

/**
 * Scanline flood fill replicating LevelParser.floodFill() verbatim.
 */
function floodFill(tileTypeMap, startX, startY, fillTile) {
  const height = tileTypeMap.length;
  const width = tileTypeMap[0].length;
  const startTileType = tileTypeMap[startY][startX];
  const stack = [[startX, startY]];

  while (stack.length > 0) {
    const pos = stack.pop();
    if (!pos) continue;
    let cx = pos[0];
    let cy = pos[1];

    // Travel up
    while (cy >= 0 && tileTypeMap[cy][cx] === startTileType) {
      cy--;
    }
    cy++;

    let reachLeft = false;
    let reachRight = false;
    while (cy < height && tileTypeMap[cy][cx] === startTileType) {
      tileTypeMap[cy][cx] = fillTile;

      if (cx > 0) {
        if (tileTypeMap[cy][cx - 1] === startTileType) {
          if (!reachLeft) {
            stack.push([cx - 1, cy]);
            reachLeft = true;
          }
        } else if (reachLeft) {
          reachLeft = false;
        }
      }

      if (cx < width - 1) {
        if (tileTypeMap[cy][cx + 1] === startTileType) {
          if (!reachRight) {
            stack.push([cx + 1, cy]);
            reachRight = true;
          }
        } else if (reachRight) {
          reachRight = false;
        }
      }

      cy++;
    }
  }
}

/**
 * Parse a Sokoban level string using the exact rules of MewesK/sokobun
 * src/engine/level/LevelParser.ts (with RENDER_PONDS=false, RENDER_PILLARS=false
 * for minimal bounding grid; floor walkability is identical either way).
 */
export function parseLevel(source, name = "unnamed") {
  let tileTypeMap = [[]];
  let playerPos = undefined;
  const boxes = [];
  const destinations = [];

  let x = 0;
  let y = 0;
  const cleaned = source.replace(/\r/g, "");
  for (const ch of cleaned) {
    switch (ch) {
      case "\n":
        x = 0;
        tileTypeMap[++y] = [];
        break;
      case "#":
        tileTypeMap[y][x++] = TileType.Wall;
        break;
      case " ":
        tileTypeMap[y][x++] = TileType.Undefined;
        break;
      case "@":
        if (playerPos !== undefined) {
          throw new Error("Invalid level (multiple player)");
        }
        playerPos = { x, y };
        tileTypeMap[y][x++] = TileType.Undefined;
        break;
      case "+":
        // Standard XSB player-on-destination extension
        if (playerPos !== undefined) {
          throw new Error("Invalid level (multiple player)");
        }
        playerPos = { x, y };
        destinations.push({ x, y });
        tileTypeMap[y][x++] = TileType.Undefined;
        break;
      case "$":
        boxes.push({ x, y });
        tileTypeMap[y][x++] = TileType.Undefined;
        break;
      case ".":
        destinations.push({ x, y });
        tileTypeMap[y][x++] = TileType.Undefined;
        break;
      case "*":
        boxes.push({ x, y });
        destinations.push({ x, y });
        tileTypeMap[y][x++] = TileType.Undefined;
        break;
      default:
        break;
    }
  }

  if (playerPos === undefined) throw new Error("Invalid level (no player)");
  if (boxes.length === 0) throw new Error("Invalid level (no boxes)");
  if (destinations.length === 0) throw new Error("Invalid level (no destinations)");
  if (boxes.length !== destinations.length) {
    throw new Error("Invalid level (box and destination count is not equal)");
  }

  // fillRows()
  let maxRowLen = 0;
  for (const row of tileTypeMap) {
    if (row.length > maxRowLen) maxRowLen = row.length;
  }
  tileTypeMap = tileTypeMap.map((row) => {
    const out = row.slice();
    while (out.length < maxRowLen) out.push(TileType.Undefined);
    return out;
  });

  // floodFillFloor()
  floodFill(tileTypeMap, playerPos.x, playerPos.y, TileType.Floor);
  for (const b of boxes) {
    if (tileTypeMap[b.y][b.x] !== TileType.Floor) {
      throw new Error(`Invalid level (box at ${b.x},${b.y} not on floor)`);
    }
  }
  for (const d of destinations) {
    if (tileTypeMap[d.y][d.x] !== TileType.Floor) {
      throw new Error(`Invalid level (destination at ${d.x},${d.y} not on floor)`);
    }
  }

  // removeWalls()
  for (const row of tileTypeMap) {
    for (let cx = 0; cx < row.length; cx++) {
      if (row[cx] === TileType.Wall) row[cx] = TileType.Undefined;
    }
  }

  // removeEmptyRows()
  const nonEmptyRows = tileTypeMap.map((row) =>
    row.some((t) => t !== TileType.Void && t !== TileType.Undefined),
  );
  let leadRows = 0;
  for (let i = 0; i < nonEmptyRows.length; i++) {
    if (!nonEmptyRows[i]) leadRows++;
    else break;
  }
  const shiftPos = (dx, dy) => {
    playerPos.x += dx;
    playerPos.y += dy;
    for (const b of boxes) {
      b.x += dx;
      b.y += dy;
    }
    for (const d of destinations) {
      d.x += dx;
      d.y += dy;
    }
  };
  shiftPos(0, -leadRows);
  tileTypeMap = tileTypeMap.filter((_, i) => nonEmptyRows[i]);

  // removeEmptyColumns()
  const nonEmptyCols = tileTypeMap[0].map((_, col) =>
    tileTypeMap.some((row) => row[col] !== TileType.Void && row[col] !== TileType.Undefined),
  );
  let leadCols = 0;
  for (let i = 0; i < nonEmptyCols.length; i++) {
    if (!nonEmptyCols[i]) leadCols++;
    else break;
  }
  shiftPos(-leadCols, 0);
  tileTypeMap = tileTypeMap.map((row) => row.filter((_, col) => nonEmptyCols[col]));

  // addBorder() (1-tile Void border around floor bounding box)
  const emptyRow = new Array(tileTypeMap[0].length).fill(TileType.Void);
  tileTypeMap = [emptyRow.slice(), ...tileTypeMap, emptyRow.slice()].map((row) => [
    TileType.Undefined,
    ...row,
    TileType.Undefined,
  ]);
  shiftPos(1, 1);

  // fillVoid()
  for (let cy = 0; cy < tileTypeMap.length; cy++) {
    for (let cx = 0; cx < tileTypeMap[0].length; cx++) {
      if (tileTypeMap[cy][cx] === TileType.Undefined) {
        tileTypeMap[cy][cx] = TileType.Void;
      }
    }
  }

  const h = tileTypeMap.length;
  const w = tileTypeMap[0].length;
  const floor = new Uint8Array(w * h);
  for (let cy = 0; cy < h; cy++) {
    for (let cx = 0; cx < w; cx++) {
      if (tileTypeMap[cy][cx] === TileType.Floor) {
        floor[cy * w + cx] = 1;
      }
    }
  }

  const playerIdx = playerPos.y * w + playerPos.x;
  const boxIdxs = boxes.map((b) => b.y * w + b.x).sort((a, b) => a - b);
  const goalIdxs = destinations.map((d) => d.y * w + d.x).sort((a, b) => a - b);

  return {
    name,
    w,
    h,
    tileTypeMap,
    floor,
    player: playerIdx,
    boxes: boxIdxs,
    goals: goalIdxs,
  };
}

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str, "utf8").digest("hex");
}

export function canonicalSerialize(boxArr, playerPos) {
  const sorted = Array.from(boxArr).sort((a, b) => a - b);
  return `${sorted.join(",")}|${playerPos}`;
}

/**
 * Execute an action sequence under the exact rules of MewesK/sokobun
 * Level.controlDirection() + Level.update() win condition.
 */
export function runActions(levelDef, actions) {
  const parsed = parseLevel(levelDef.xsb, levelDef.name);
  const { w, h, floor, goals } = parsed;
  const size = w * h;

  const box = new Uint8Array(size);
  for (const b of parsed.boxes) box[b] = 1;
  const goalSet = new Uint8Array(size);
  for (const g of goals) goalSet[g] = 1;

  let player = parsed.player;
  let pushes = 0;
  let blockedMoves = 0;
  let legal = true;
  const normActions = [];

  const getBoxes = () => {
    const out = [];
    for (let i = 0; i < size; i++) if (box[i]) out.push(i);
    return out;
  };

  const trace = [canonicalSerialize(getBoxes(), player)];

  for (const rawAct of actions) {
    const ch = String(rawAct).toUpperCase();
    const k = "UDLR".indexOf(ch);
    if (k < 0) throw new Error(`Invalid action code: ${JSON.stringify(rawAct)}`);
    normActions.push(ch);

    const dx = DIRS[k][0];
    const dy = DIRS[k][1];
    const px = player % w;
    const py = Math.floor(player / w);
    const nx = px + dx;
    const ny = py + dy;
    const next = ny * w + nx;

    if (nx < 0 || nx >= w || ny < 0 || ny >= h || !floor[next]) {
      legal = false;
      blockedMoves++;
    } else if (box[next]) {
      const bx = nx + dx;
      const by = ny + dy;
      const beyond = by * w + bx;
      if (bx < 0 || bx >= w || by < 0 || by >= h || !floor[beyond] || box[beyond]) {
        legal = false;
        blockedMoves++;
      } else {
        box[next] = 0;
        box[beyond] = 1;
        player = next;
        pushes++;
      }
    } else {
      player = next;
    }

    trace.push(canonicalSerialize(getBoxes(), player));
  }

  let boxesOnGoal = 0;
  for (let i = 0; i < size; i++) {
    if (box[i] && goalSet[i]) boxesOnGoal++;
  }
  const solved = legal && boxesOnGoal === goals.length;
  const totalMoves = normActions.length;
  const effectiveMoves = totalMoves - blockedMoves;
  const finalScore = solved ? 10000 - totalMoves : boxesOnGoal * 100 - totalMoves;

  const actionsSha256 = sha256Hex(normActions.join(","));
  const stateSha256 = sha256Hex(trace.join("\n"));
  const determinismHash = sha256Hex(
    `${levelDef.id}|${actionsSha256}|${stateSha256}|${finalScore}|${totalMoves}|${solved}`,
  );

  return {
    solved,
    legal,
    totalMoves,
    effectiveMoves,
    pushes,
    blockedMoves,
    boxesOnGoal,
    finalScore,
    actions: normActions,
    actionsSha256,
    stateSha256,
    determinismHash,
    finalState: trace[trace.length - 1],
  };
}

export function doubleRunVerify(levelDef, actions) {
  const run1 = runActions(levelDef, actions);
  const run2 = runActions(levelDef, actions);
  const match =
    run1.determinismHash === run2.determinismHash &&
    run1.actionsSha256 === run2.actionsSha256 &&
    run1.stateSha256 === run2.stateSha256 &&
    run1.finalScore === run2.finalScore &&
    run1.totalMoves === run2.totalMoves &&
    run1.pushes === run2.pushes &&
    run1.solved === run2.solved;
  return { match, run1, run2 };
}
