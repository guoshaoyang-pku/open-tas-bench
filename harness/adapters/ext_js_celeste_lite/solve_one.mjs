import fs from "node:fs";
import { encodeRle, runRoom, runRoomRle } from "./adapter.mjs";
import { beamSolveRoom, tightenActions } from "./solver.mjs";

const roomId = process.argv[2];
const outPath = process.argv[3];
const baselineRle = process.argv[4] || "";
const beamWidth = Number(process.argv[5] || 180);
const maxTicks = Number(process.argv[6] || 360);

const t0 = Date.now();
const baseRes = baselineRle ? runRoom(roomId, runRoomRle(baselineRle)) : null;

// Beam search from scratch
const beam = beamSolveRoom(roomId, { beamWidth, maxTicks, maxRounds: 80 });
let chosenActions = null;
let chosenSource = "none";

if (beam && beam.cleared) {
  const tight = tightenActions(roomId, beam.actions, { passes: 4 });
  chosenActions = tight.actions;
  chosenSource = "beam_bfs_tas";
}

// If baseline also cleared, tighten it too and compare
let tightBase = null;
if (baseRes && baseRes.cleared) {
  tightBase = tightenActions(roomId, runRoomRle(baselineRle), { passes: 4 });
  if (!chosenActions || tightBase.ticks < chosenActions.length) {
    chosenActions = tightBase.actions;
    chosenSource = "baseline_tightened";
  }
}

// Double-run SHA-256 verification from tick 0
let verify = null;
let hashMatch = false;
if (chosenActions) {
  const r1 = runRoom(roomId, chosenActions);
  const r2 = runRoom(roomId, chosenActions);
  hashMatch = r1.determinism_hash === r2.determinism_hash;
  if (!hashMatch) throw new Error(`Determinism mismatch on ${roomId}!`);
  verify = r1;
}

const result = {
  room_id: roomId,
  baseline: baseRes
    ? { cleared: baseRes.cleared, ticks: baseRes.ticks, deaths: baseRes.deaths, hash: baseRes.determinism_hash }
    : null,
  beam_raw_ticks: beam ? beam.ticks : null,
  beam_cleared: Boolean(beam && beam.cleared),
  source: chosenSource,
  cleared: Boolean(verify && verify.cleared),
  ticks: verify ? verify.ticks : null,
  deaths: verify ? verify.deaths : null,
  determinism_hash: verify ? verify.determinism_hash : null,
  verified_double_run: hashMatch,
  actions_rle: chosenActions ? encodeRle(chosenActions) : null,
  actions: chosenActions || [],
  elapsed_ms: Date.now() - t0,
};

fs.writeFileSync(outPath, JSON.stringify(result, null, 2));
console.log(
  `${roomId.padEnd(13)} ${result.cleared ? "CLEAR" : "FAIL "} ` +
  `base=${baseRes ? (baseRes.cleared ? baseRes.ticks : "FAIL") : "NONE"} ` +
  `beam=${beam ? beam.ticks : "FAIL"} ` +
  `best=${result.ticks ?? "FAIL"} (${chosenSource}) ` +
  `d=${result.deaths ?? "-"} 2x=${hashMatch} ${result.elapsed_ms}ms`
);
