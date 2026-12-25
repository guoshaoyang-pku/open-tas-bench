/**
 * Benchmark runner & double-run SHA-256 verifier for ext_js_triqui_engine.
 * Emits canonical replay JSONs matching open-tas-bench replay.schema.json (v1.0).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  GAME_ID,
  UPSTREAM_REPO,
  COMMIT_SHA,
  UPSTREAM_LICENSE,
  TICK_RATE_HZ,
  ROOMS,
  replayActions,
} from "./adapter.mjs";
import { solveBaseline, solveBeamTAS } from "./solver.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, "../../../submissions/runs");
fs.mkdirSync(OUT_DIR, { recursive: true });

const NOW_ISO = new Date().toISOString().replace(/\.\d+Z$/, "Z");
const ROOM_ORDER = ["minimal", "dash", "walljump", "airjump", "oneway"];

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  upstream_license: UPSTREAM_LICENSE,
  tick_rate_hz: TICK_RATE_HZ,
  verified_at: NOW_ISO,
  rooms: {},
};

for (const roomId of ROOM_ORDER) {
  const room = ROOMS[roomId];
  console.log(`\n=== Room: ${roomId} (${room.source}) ===`);

  const base = solveBaseline(roomId);
  const bRun1 = replayActions(roomId, base.actions, true);
  const bRun2 = replayActions(roomId, base.actions, true);
  const bMatch = bRun1.determinismHash === bRun2.determinismHash;
  if (!bMatch) throw new Error(`Baseline non-deterministic on ${roomId}!`);

  console.log(
    `  Baseline: cleared=${bRun1.cleared} ticks=${bRun1.ticks} deaths=${bRun1.deaths} hash=${bRun1.determinismHash.slice(0, 18)}... match=${bMatch}`
  );

  const tas = solveBeamTAS(roomId);
  let tRun1 = null;
  let tRun2 = null;
  let tMatch = false;

  if (tas.cleared) {
    tRun1 = replayActions(roomId, tas.actions, true);
    tRun2 = replayActions(roomId, tas.actions, true);
    tMatch = tRun1.determinismHash === tRun2.determinismHash;
    if (!tMatch) throw new Error(`TAS non-deterministic on ${roomId}!`);
    console.log(
      `  TAS:      cleared=${tRun1.cleared} ticks=${tRun1.ticks} (raw=${tas.rawBeamTicks}) deaths=${tRun1.deaths} evals=${tas.evals} time=${tas.elapsedSec.toFixed(3)}s hash=${tRun1.determinismHash.slice(0, 18)}... match=${tMatch}`
    );
  } else {
    console.log(`  TAS:      FAILED to clear (${tas.evals} evals, ${tas.elapsedSec.toFixed(3)}s)`);
  }

  // Write canonical replay JSONs
  const baseFile = `${GAME_ID}_${roomId}_baseline_scripted_seed42.json`;
  const baseReplay = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: `triqui_${roomId}`,
    rng_seed: 42,
    tick_rate_hz: TICK_RATE_HZ,
    actions: bRun1.actionsUsed,
    final_score: bRun1.ticks,
    frames_or_moves: bRun1.ticks,
    metric_label: "ticks",
    higher_is_better: false,
    determinism_hash: bRun1.determinismHash,
    agent_id: "baseline_scripted",
    verified_at: NOW_ISO,
    verified_double_run: bMatch,
    notes: `Scripted human-style baseline on ${room.source} (120 Hz fixed step, 0 RNG/clock).`,
    extra: {
      room_id: roomId,
      upstream_source: room.source,
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
      cleared: bRun1.cleared,
      deaths: bRun1.deaths,
      rng_calls: 0,
      final_state: bRun1.finalState,
      actions_sha256: bRun1.actionsSha256,
      elapsed_sec: bRun1.elapsedSec,
      search_evals: base.evals,
      search_elapsed_sec: Number(base.elapsedSec.toFixed(4)),
    },
  };
  fs.writeFileSync(path.join(OUT_DIR, baseFile), JSON.stringify(baseReplay, null, 2));

  let tasFile = null;
  if (tas.cleared && tRun1) {
    tasFile = `${GAME_ID}_${roomId}_tas_beam_astar_seed42.json`;
    const tasReplay = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: `triqui_${roomId}`,
      rng_seed: 42,
      tick_rate_hz: TICK_RATE_HZ,
      actions: tRun1.actionsUsed,
      final_score: tRun1.ticks,
      frames_or_moves: tRun1.ticks,
      metric_label: "ticks",
      higher_is_better: false,
      determinism_hash: tRun1.determinismHash,
      agent_id: "tas_beam_astar",
      verified_at: NOW_ISO,
      verified_double_run: tMatch,
      notes: `Frame-exact Beam/A* + tick-deletion polish on ${room.source} (120 Hz fixed step, 0 RNG/clock).`,
      extra: {
        room_id: roomId,
        upstream_source: room.source,
        upstream_repo: UPSTREAM_REPO,
        upstream_license: UPSTREAM_LICENSE,
        cleared: tRun1.cleared,
        deaths: tRun1.deaths,
        rng_calls: 0,
        final_state: tRun1.finalState,
        actions_sha256: tRun1.actionsSha256,
        elapsed_sec: tRun1.elapsedSec,
        raw_beam_ticks: tas.rawBeamTicks,
        baseline_ticks: bRun1.ticks,
        baseline_cleared: bRun1.cleared,
        tick_delta_vs_baseline: bRun1.cleared ? tRun1.ticks - bRun1.ticks : null,
        search_evals: tas.evals,
        search_elapsed_sec: Number(tas.elapsedSec.toFixed(4)),
      },
    };
    fs.writeFileSync(path.join(OUT_DIR, tasFile), JSON.stringify(tasReplay, null, 2));
  }

  summary.rooms[roomId] = {
    source: room.source,
    baseline: {
      file: baseFile,
      cleared: bRun1.cleared,
      ticks: bRun1.ticks,
      seconds: Number((bRun1.ticks / TICK_RATE_HZ).toFixed(3)),
      deaths: bRun1.deaths,
      determinism_hash: bRun1.determinismHash,
      verified_double_run: bMatch,
    },
    tas: tas.cleared
      ? {
          file: tasFile,
          cleared: tRun1.cleared,
          ticks: tRun1.ticks,
          raw_beam_ticks: tas.rawBeamTicks,
          seconds: Number((tRun1.ticks / TICK_RATE_HZ).toFixed(3)),
          deaths: tRun1.deaths,
          evals: tas.evals,
          search_elapsed_sec: Number(tas.elapsedSec.toFixed(4)),
          determinism_hash: tRun1.determinismHash,
          actions_sha256: tRun1.actionsSha256,
          verified_double_run: tMatch,
          tick_delta_vs_baseline: bRun1.cleared ? tRun1.ticks - bRun1.ticks : null,
        }
      : { cleared: false, evals: tas.evals, search_elapsed_sec: Number(tas.elapsedSec.toFixed(4)) },
  };
}

fs.writeFileSync(path.join(__dirname, "summary.json"), JSON.stringify(summary, null, 2));
console.log("\nSaved summary.json");
