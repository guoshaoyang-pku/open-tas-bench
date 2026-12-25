import crypto from "node:crypto";
import { Game, GameStatus } from "./core/index.mjs";

export const UPSTREAM_REPO = "Napero/multiminesweeper";
export const UPSTREAM_COMMIT = "2fcc0134855f819a0632bc2f833cf96050dc4537";
export const UPSTREAM_LICENSE = "MIT (per README; no standalone LICENSE file)";
export const GAME_ID = "ext_js_multiminesweeper";
export const METRIC_LABEL = "safe_cells_opened (higher_is_better)";

export function sha256(obj) {
  const s = typeof obj === "string" ? obj : JSON.stringify(obj);
  return "sha256:" + crypto.createHash("sha256").update(s).digest("hex");
}

export function replayGame(config, actions) {
  const game = new Game(config);
  for (const act of actions) {
    const kind = act[0];
    const r = act[1];
    const c = act[2];
    if (kind === "open") {
      game.open(r, c);
    } else if (kind === "flag") {
      const target = act[3];
      let guard = 0;
      while (game.cellView(r, c).markerCount !== target && guard < 16) {
        game.cycleMarker(r, c);
        guard++;
      }
    } else {
      throw new Error(`Unknown action kind: ${kind}`);
    }
  }
  return game;
}

export function extractFinalState(game) {
  const { rows, cols } = game.config;
  let safeTotal = 0;
  let safeOpened = 0;
  let minesFlaggedExact = 0;
  let minesFlaggedAny = 0;
  let mineCellsTotal = 0;
  const boardDigest = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = game.cell(r, c);
      if (cell.mineCount === 0) {
        safeTotal++;
        if (cell.opened) safeOpened++;
      } else {
        mineCellsTotal++;
        if (cell.markerCount === cell.mineCount) minesFlaggedExact++;
        if (cell.markerCount !== 0) minesFlaggedAny++;
      }
      boardDigest.push(`${cell.opened ? 1 : 0}:${cell.markerCount}:${cell.mineCount}`);
    }
  }

  return {
    status: game.status,
    solved: game.status === GameStatus.Won,
    safe_cells_opened: safeOpened,
    safe_cell_total: safeTotal,
    clear_pct: safeTotal > 0 ? Number(((safeOpened / safeTotal) * 100).toFixed(2)) : 0,
    mine_cells_total: mineCellsTotal,
    mines_flagged_exact: minesFlaggedExact,
    mines_flagged_any: minesFlaggedAny,
    exploded_pos: game.explodedPos,
    board_digest_sha256: sha256(boardDigest.join("|")),
  };
}

export function verifyDoubleRun(config, actions) {
  const g1 = replayGame(config, actions);
  const g2 = replayGame(config, actions);
  const s1 = extractFinalState(g1);
  const s2 = extractFinalState(g2);

  const actionsHash = sha256(actions);
  const stateHash1 = sha256(s1);
  const stateHash2 = sha256(s2);

  const detPayload1 = {
    game_id: GAME_ID,
    commit_sha: UPSTREAM_COMMIT,
    config,
    actions_sha256: actionsHash,
    state_sha256: stateHash1,
    final_score: s1.safe_cells_opened,
    status: s1.status,
  };
  const detPayload2 = {
    game_id: GAME_ID,
    commit_sha: UPSTREAM_COMMIT,
    config,
    actions_sha256: actionsHash,
    state_sha256: stateHash2,
    final_score: s2.safe_cells_opened,
    status: s2.status,
  };

  const det1 = sha256(detPayload1);
  const det2 = sha256(detPayload2);
  const matched = det1 === det2 && stateHash1 === stateHash2;

  return {
    verified: matched,
    finalState: s1,
    actions_sha256: actionsHash,
    state_sha256: stateHash1,
    determinism_hash: det1,
  };
}
