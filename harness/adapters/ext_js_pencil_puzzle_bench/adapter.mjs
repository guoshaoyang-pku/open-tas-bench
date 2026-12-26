import crypto from "node:crypto";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
export const pzpr = require(path.join(__dirname, "vendor", "pzpr.js"));

export function sha256Prefixed(data) {
  return "sha256:" + crypto.createHash("sha256").update(data).digest("hex");
}

export function openPuzzle(puzzleUrl) {
  const p = new pzpr.Puzzle();
  p.open(puzzleUrl);
  p.setMode("play");
  return p;
}

/**
 * Execute a single canonical pzpr.js input string (compatible with ppbench/puzzle.py send_move).
 * Supported formats:
 *   "mouse,left,x,y" | "mouse,right,x,y"
 *   "mouse,left,x1,y1,x2,y2,..."
 *   "cursor,x,y;key,v"
 */
export function execAction(p, action) {
  for (const part of String(action).split(";")) {
    const tokens = part.trim().split(",").map((s) => s.trim());
    if (!tokens.length || !tokens[0]) continue;
    const cmd = tokens[0];
    if (cmd === "mouse") {
      const btn = tokens[1];
      const coords = tokens.slice(2).map((n) => parseInt(n, 10));
      p.mouse.inputPath(btn, ...coords);
    } else if (cmd === "cursor") {
      const x = parseInt(tokens[1], 10);
      const y = parseInt(tokens[2], 10);
      p.cursor.init(x, y);
    } else if (cmd === "key") {
      const keys = tokens.slice(1);
      p.key.inputKeys(...keys);
    } else {
      throw new Error(`Unsupported pzpr action command: ${cmd}`);
    }
  }
}

export function replayAndVerify(puzzleUrl, actions) {
  const p = openPuzzle(puzzleUrl);
  for (const act of actions) {
    execAction(p, act);
  }
  const chk = p.check(true);
  const complete = Boolean(chk && chk.complete);
  const lastcode = chk ? chk.lastcode : null;
  const solved = complete && lastcode === null;
  const stateText = p.getFileData();
  const actionsSha = sha256Prefixed(JSON.stringify(actions));
  const stateSha = sha256Prefixed(stateText);
  return {
    solved,
    complete,
    lastcode,
    stateText,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
    puzzle: p,
  };
}
