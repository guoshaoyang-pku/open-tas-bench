import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_COURSE_ID,
  EDGE_LINKS,
  getCourse,
  getHole,
  hazardsForHole,
  holeScoreLabel,
  pickupLimit,
  scoreToPar,
  simulateShot,
  totalScoreToPar,
} from "./core/golf_2d_core.mjs";

export const GAME_ID = "ext_js_golf_2d_demo";
export const COMMIT_SHA = "073ebcb314f0bd758b4557ebc11802a96f5d6b76";
export const TICK_RATE_HZ = 60;
export const COURSE_ID = DEFAULT_COURSE_ID;

export {
  DEFAULT_COURSE_ID,
  EDGE_LINKS,
  getCourse,
  getHole,
  hazardsForHole,
  holeScoreLabel,
  pickupLimit,
  scoreToPar,
  simulateShot,
  totalScoreToPar,
};

function round6(n) {
  return Math.round(n * 1e6) / 1e6;
}

function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function normalizeShot(action) {
  const angle = Number(action?.angle);
  const power = Number(action?.power);
  if (!Number.isFinite(angle) || !Number.isFinite(power)) {
    throw new Error(`Invalid shot action: ${JSON.stringify(action)}`);
  }
  return {
    angle,
    power: Math.min(Math.max(power, 0), 1),
  };
}

export function simulateHoleActions(holeIndex, actions) {
  const hole = getHole(COURSE_ID, holeIndex);
  const limit = pickupLimit(hole.par);
  const hash = crypto.createHash("sha256");
  hash.update(`game=${GAME_ID};commit=${COMMIT_SHA};hole=${hole.id};par=${hole.par};limit=${limit};`);

  let pos = { x: hole.tee.x, y: hole.tee.y };
  let strokes = 0;
  let penaltyStrokes = 0;
  let sunk = false;
  let pickedUp = false;
  let shotsUsed = 0;
  let totalKeyframes = 0;
  let totalDurationMs = 0;
  const shotLog = [];

  for (let i = 0; i < actions.length; i++) {
    if (sunk || pickedUp) break;
    const shot = normalizeShot(actions[i]);
    const res = simulateShot(hole, pos, shot);
    shotsUsed += 1;
    strokes += 1 + res.penaltyStrokes;
    penaltyStrokes += res.penaltyStrokes;
    totalKeyframes += res.keyframes.length;
    totalDurationMs += res.keyframes[res.keyframes.length - 1]?.t ?? 0;

    hash.update(
      `s${i}|a=${shot.angle.toFixed(10)}|p=${shot.power.toFixed(10)}|fx=${round6(res.final.x)}|fy=${round6(res.final.y)}|pen=${res.penaltyStrokes}|sunk=${res.sunk}|kf=${res.keyframes.length}\n`
    );

    shotLog.push({
      shot_index: i,
      angle: shot.angle,
      power: shot.power,
      final: { x: round6(res.final.x), y: round6(res.final.y) },
      penalty_strokes: res.penaltyStrokes,
      sunk: res.sunk,
      keyframes: res.keyframes.length,
      duration_ms: res.keyframes[res.keyframes.length - 1]?.t ?? 0,
    });

    pos = { x: res.final.x, y: res.final.y };
    if (res.sunk) {
      sunk = true;
    } else if (strokes >= limit) {
      strokes = limit;
      pickedUp = true;
    }
  }

  const finalDist = Math.hypot(pos.x - hole.cup.x, pos.y - hole.cup.y);
  const effectiveStrokes = sunk || pickedUp ? strokes : strokes;
  const relPar = sunk || pickedUp ? scoreToPar(effectiveStrokes, hole.par) : null;
  hash.update(`END|strokes=${effectiveStrokes}|sunk=${sunk}|picked=${pickedUp}|dist=${round6(finalDist)}\n`);

  return {
    level_id: hole.id,
    hole_index: holeIndex,
    hole_name: hole.name,
    par: hole.par,
    pickup_limit: limit,
    shots_used: shotsUsed,
    total_strokes: effectiveStrokes,
    penalty_strokes: penaltyStrokes,
    sunk,
    picked_up: pickedUp,
    score_to_par: relPar,
    score_label: holeScoreLabel(effectiveStrokes, hole.par, pickedUp),
    final_pos: { x: round6(pos.x), y: round6(pos.y) },
    final_dist_to_cup: round6(finalDist),
    total_keyframes: totalKeyframes,
    total_duration_ms: totalDurationMs,
    determinism_hash: "sha256:" + hash.digest("hex"),
    actions_sha256: sha256Hex(JSON.stringify(actions.slice(0, shotsUsed).map(normalizeShot))),
    shot_log: shotLog,
  };
}

export function simulateCourseActions(actions) {
  const course = getCourse(COURSE_ID);
  const hash = crypto.createHash("sha256");
  hash.update(`game=${GAME_ID};commit=${COMMIT_SHA};course=${course.id};holes=${course.holes.length};`);

  const holeResults = [];
  const strokesByHole = [];
  const pars = course.holes.map((h) => h.par);
  let cursor = 0;
  let totalPenalty = 0;
  let totalKeyframes = 0;
  let totalDurationMs = 0;
  let allSunk = true;

  for (let hIdx = 0; hIdx < course.holes.length; hIdx++) {
    const hole = course.holes[hIdx];
    const limit = pickupLimit(hole.par);
    const slice = actions.slice(cursor, cursor + limit + 2);
    const res = simulateHoleActions(hIdx, slice);
    cursor += res.shots_used;
    holeResults.push(res);
    strokesByHole.push(res.total_strokes);
    totalPenalty += res.penalty_strokes;
    totalKeyframes += res.total_keyframes;
    totalDurationMs += res.total_duration_ms;
    if (!res.sunk) allSunk = false;
    hash.update(`H${hIdx}:${res.level_id}:${res.determinism_hash}\n`);
  }

  const totalStrokes = strokesByHole.reduce((a, b) => a + b, 0);
  const relPar = totalScoreToPar(strokesByHole, pars);
  hash.update(`COURSE_END|total=${totalStrokes}|rel=${relPar}|all_sunk=${allSunk}\n`);

  return {
    level_id: "edge-links-course",
    course_id: course.id,
    course_name: course.name,
    hole_pars: pars,
    total_par: pars.reduce((a, b) => a + b, 0),
    strokes_by_hole: strokesByHole,
    shots_used: cursor,
    total_strokes: totalStrokes,
    penalty_strokes: totalPenalty,
    all_sunk: allSunk,
    score_to_par: relPar,
    total_keyframes: totalKeyframes,
    total_duration_ms: totalDurationMs,
    determinism_hash: "sha256:" + hash.digest("hex"),
    actions_sha256: sha256Hex(JSON.stringify(actions.slice(0, cursor).map(normalizeShot))),
    hole_results: holeResults,
  };
}

export function replayObject(replay) {
  if (replay.level_id === "edge-links-course") {
    return simulateCourseActions(replay.actions);
  }
  const holeIndex = EDGE_LINKS.holes.findIndex((h) => h.id === replay.level_id);
  if (holeIndex < 0) {
    throw new Error(`Unknown level_id: ${replay.level_id}`);
  }
  return simulateHoleActions(holeIndex, replay.actions);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const cmd = process.argv[2];
  const file = process.argv[3];
  if (cmd === "verify" && file) {
    const replay = JSON.parse(fs.readFileSync(file, "utf8"));
    const r1 = replayObject(replay);
    const r2 = replayObject(replay);
    const ok =
      r1.determinism_hash === r2.determinism_hash &&
      r1.determinism_hash === replay.determinism_hash &&
      r1.total_strokes === replay.final_score;
    console.log(
      JSON.stringify({
        file: path.basename(file),
        level_id: replay.level_id,
        agent_id: replay.agent_id,
        ok,
        expected_hash: replay.determinism_hash,
        run1_hash: r1.determinism_hash,
        run2_hash: r2.determinism_hash,
        strokes: r1.total_strokes,
        sunk: r1.sunk ?? r1.all_sunk,
      })
    );
    process.exit(ok ? 0 : 1);
  } else {
    console.error("Usage: node adapter.mjs verify <replay.json>");
    process.exit(2);
  }
}
