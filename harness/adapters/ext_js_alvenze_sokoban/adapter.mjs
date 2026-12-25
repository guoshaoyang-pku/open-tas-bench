import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const UPSTREAM_REPO = "alvenze/sokoban-solver";
export const UPSTREAM_COMMIT_FULL = "8cd7dc33550be020dc91b0746a63506722f42417";
export const UPSTREAM_COMMIT_SHORT = "8cd7dc3355";
export const UPSTREAM_LICENSE = "MIT";
export const UPSTREAM_SHIM_DESC =
  "Env-dir CLI shim setting MAKEFUN_INPUT_DIR/MAKEFUN_OUTPUT_DIR for unmodified upstream_main.ts via Node 22 --experimental-strip-types";
export const METRIC_LABEL =
  "Move-optimal score (10000 - total_moves when solved; higher is better)";

/** Four directions matching upstream main.ts: [dx, dy, walkChar, pushChar]. */
export const DIRS = Object.freeze([
  [0, -1, "u", "U"],
  [0, 1, "d", "D"],
  [-1, 0, "l", "L"],
  [1, 0, "r", "R"],
]);

/**
 * Parse an XSB level string using the exact rules of alvenze/sokoban-solver/main.ts.
 */
export function parseLevel(text) {
  const rows = text.split("\n").map((r) => r.replace(/\r$/, "")).filter((r) => r.length > 0);
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const wall = new Uint8Array(w * h).fill(1);
  const goals = [];
  const boxes = [];
  let player = -1;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      const i = y * w + x;
      if (ch === "#") continue;
      wall[i] = 0;
      if (ch === "." || ch === "*" || ch === "+") goals.push(i);
      if (ch === "$" || ch === "*") boxes.push(i);
      if (ch === "@" || ch === "+") player = i;
    }
  });
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) wall[y * w + x] = 1;
    }
  }
  boxes.sort((a, b) => a - b);
  goals.sort((a, b) => a - b);
  if (player < 0) throw new Error("XSB level missing player (@ or +)");
  if (boxes.length !== goals.length) {
    throw new Error(`Box/goal mismatch: ${boxes.length} boxes vs ${goals.length} goals`);
  }
  return { w, h, wall, goals, boxes, player };
}

/** Pull-back live squares (exact upstream logic). */
export function liveSquares(w, wall, goals) {
  const live = new Uint8Array(wall.length);
  const queue = [...goals];
  for (const g of goals) live[g] = 1;
  for (let qi = 0; qi < queue.length; qi++) {
    const x = queue[qi];
    for (let k = 0; k < 4; k++) {
      const d = DIRS[k][1] * w + DIRS[k][0];
      const y = x - d;
      if (y >= 0 && y < wall.length && y - d >= 0 && y - d < wall.length && !wall[y] && !wall[y - d] && !live[y]) {
        live[y] = 1;
        queue.push(y);
      }
    }
  }
  return live;
}

/** Pull-back shortest box-alone push distance to nearest goal (exact upstream logic). */
export function pullDistances(w, wall, goals) {
  const dist = new Int32Array(wall.length).fill(-1);
  const queue = [...goals];
  for (const g of goals) dist[g] = 0;
  for (let qi = 0; qi < queue.length; qi++) {
    const x = queue[qi];
    for (let k = 0; k < 4; k++) {
      const d = DIRS[k][1] * w + DIRS[k][0];
      const y = x - d;
      if (y >= 0 && y < wall.length && y - d >= 0 && y - d < wall.length && !wall[y] && !wall[y - d] && dist[y] < 0) {
        dist[y] = dist[x] + 1;
        queue.push(y);
      }
    }
  }
  return dist;
}

/** Room decomposition detector (exact upstream logic). */
export function roomsOf(level) {
  const { w, wall, goals, boxes, player } = level;
  const live = liveSquares(w, wall, goals);
  const row = Math.floor(player / w);
  const cut = new Uint8Array(wall.length);
  for (let x = 0; x < w; x++) {
    const i = row * w + x;
    if (!wall[i] && !live[i]) cut[i] = 1;
  }
  if (boxes.some((b) => cut[b])) return null;
  const part = new Int32Array(wall.length).fill(-1);
  const rooms = [];
  for (let s = 0; s < wall.length; s++) {
    if (wall[s] || cut[s] || part[s] >= 0) continue;
    const squares = [s];
    part[s] = rooms.length;
    for (let i = 0; i < squares.length; i++) {
      const p = squares[i];
      for (const q of [p - w, p + w, p - 1, p + 1]) {
        if (q >= 0 && q < wall.length && !wall[q] && !cut[q] && part[q] < 0) {
          part[q] = rooms.length;
          squares.push(q);
        }
      }
    }
    rooms.push({ squares, boxes: [], goals: [] });
  }
  for (const b of boxes) {
    if (part[b] < 0) return null;
    rooms[part[b]].boxes.push(b);
  }
  for (const g of goals) {
    if (part[g] < 0) return null;
    rooms[part[g]].goals.push(g);
  }
  const out = rooms.filter((r) => r.boxes.length > 0);
  for (const r of out) {
    if (r.boxes.length !== r.goals.length) return null;
    r.boxes.sort((a, b) => a - b);
    r.goals.sort((a, b) => a - b);
  }
  return out;
}

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str, "utf8").digest("hex");
}

export function canonicalSerialize(boxArr, playerPos) {
  const sorted = Array.from(boxArr).sort((a, b) => a - b);
  return `${sorted.join(",")}|${playerPos}`;
}

/**
 * Execute an action sequence (array of "U"/"D"/"L"/"R" or case-insensitive chars)
 * under the exact rules of alvenze/sokoban-solver/main.ts replay().
 */
export function runActions(levelDef, actions) {
  const parsed = parseLevel(levelDef.xsb);
  const { w, wall, goals } = parsed;
  const box = new Uint8Array(wall.length);
  for (const b of parsed.boxes) box[b] = 1;
  const goalSet = new Uint8Array(wall.length);
  for (const g of goals) goalSet[g] = 1;

  let player = parsed.player;
  let pushes = 0;
  let blockedMoves = 0;
  let legal = true;
  const normActions = [];

  const getBoxes = () => {
    const out = [];
    for (let i = 0; i < box.length; i++) if (box[i]) out.push(i);
    return out;
  };

  const trace = [canonicalSerialize(getBoxes(), player)];

  for (const rawAct of actions) {
    const ch = String(rawAct).toUpperCase();
    const k = "UDLR".indexOf(ch);
    if (k < 0) {
      throw new Error(`Invalid action code: ${JSON.stringify(rawAct)}`);
    }
    normActions.push(ch);
    const d = DIRS[k][1] * w + DIRS[k][0];
    const next = player + d;
    if (wall[next]) {
      legal = false;
      blockedMoves++;
    } else if (box[next]) {
      const beyond = next + d;
      if (wall[beyond] || box[beyond]) {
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
  for (let i = 0; i < box.length; i++) {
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

/**
 * Invoke the unmodified upstream alvenze/sokoban-solver/main.ts via the
 * MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR directory shim.
 */
export function runUpstreamAlvenzeShim(levels, { workRoot } = {}) {
  const baseDir = workRoot ?? tmpdir();
  const shimDir = mkdtempSync(join(baseDir, "alvenze_shim_"));
  const inDir = join(shimDir, "input");
  const outDir = join(shimDir, "output");
  try {
    mkdirSync(inDir, { recursive: true });
    mkdirSync(outDir, { recursive: true });
    for (const lvl of levels) {
      const idDir = join(inDir, lvl.id);
      mkdirSync(idDir, { recursive: true });
      writeFileSync(join(idDir, "level.txt"), lvl.xsb.trim() + "\n", "utf8");
    }
    const t0 = process.hrtime.bigint();
    execFileSync(
      process.execPath,
      ["--experimental-strip-types", join(__dirname, "upstream_main.ts")],
      {
        env: {
          ...process.env,
          MAKEFUN_INPUT_DIR: inDir,
          MAKEFUN_OUTPUT_DIR: outDir,
        },
        stdio: "pipe",
      },
    );
    const totalElapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
    const solutions = new Map();
    for (const lvl of levels) {
      const solPath = join(outDir, lvl.id, "solution.txt");
      const raw = readFileSync(solPath, "utf8").trim();
      const actions = raw.length > 0 ? raw.split("").map((c) => c.toUpperCase()) : [];
      solutions.set(lvl.id, { actions, raw, batchElapsedSec: totalElapsedSec });
    }
    return solutions;
  } finally {
    rmSync(shimDir, { recursive: true, force: true });
  }
}
