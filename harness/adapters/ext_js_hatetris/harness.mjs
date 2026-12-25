#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { getLogic, encodeHex, encodeRaw } from "./engine.mjs";

function sha256(str) {
  return "sha256:" + createHash("sha256").update(str).digest("hex");
}

function hashResult(res) {
  return sha256(
    JSON.stringify({
      score: res.score,
      well: res.well,
      gameOver: res.gameOver,
      piecesPlaced: res.piecesPlaced,
      movesApplied: res.movesApplied,
      pieceSequence: res.pieceSequence,
    })
  );
}

const args = process.argv.slice(2);
if (args[0] === "--verify" && args[1]) {
  const sub = JSON.parse(readFileSync(args[1], "utf8"));
  const logic = getLogic();
  const r1 = logic.replayMoves(sub.actions);
  const r2 = logic.replayMoves(sub.actions);
  const h1 = hashResult(r1);
  const h2 = hashResult(r2);
  const ok =
    h1 === h2 &&
    h1 === sub.determinism_hash &&
    r1.score === sub.final_score &&
    r1.movesApplied === sub.frames_or_moves;

  console.log(
    JSON.stringify(
      {
        file: args[1],
        agent_id: sub.agent_id,
        ok,
        double_run_match: h1 === h2,
        hash_match: h1 === sub.determinism_hash,
        score: r1.score,
        pieces_placed: r1.piecesPlaced,
        moves_applied: r1.movesApplied,
        game_over: r1.gameOver,
        determinism_hash: h1,
        hatetris_replay_hex_len: encodeHex(sub.actions).length,
        actions_sha256: sha256(encodeRaw(sub.actions)),
      },
      null,
      2
    )
  );
  process.exit(ok ? 0 : 1);
} else {
  console.log("Usage: node harness.mjs --verify <submission.json>");
  process.exit(2);
}
