import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  UnicornDriftAdapter,
  replayActions,
  TICK_HZ,
  DT,
  COMMIT_SHA,
  UPSTREAM_REPO,
  UPSTREAM_LICENSE,
  C,
  P,
  trackLen,
  pads,
  frameAt,
  tangentYaw,
} from "./adapter.mjs";

const OUT_ADAPTER = "/tmp/open-tas-ext-batch23/unicorn_work/out/adapter";
const OUT_RUNS = "/tmp/open-tas-ext-batch23/unicorn_work/out/runs";
fs.mkdirSync(OUT_ADAPTER, { recursive: true });
fs.mkdirSync(OUT_RUNS, { recursive: true });

function wrapDelta(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function makeTempFrame() {
  return { s: 0, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, nx: 0, ny: 0, nz: 0, ux: 0, uy: 0, uz: 0 };
}

function runBaselineNoop() {
  const env = new UnicornDriftAdapter();
  for (let i = 0; i < 600; i++) env.step("N");
  return { actions: env.actions.slice(), metrics: env.metrics(), stateHash: env.stateHash() };
}

function runBaselineGasOnly() {
  const env = new UnicornDriftAdapter();
  for (let i = 0; i < 1800; i++) {
    env.step(P.countdown > 0 ? "N" : "W");
    if (P.finished) break;
  }
  return { actions: env.actions.slice(), metrics: env.metrics(), stateHash: env.stateHash() };
}

function runBaselinePFollow() {
  const env = new UnicornDriftAdapter();
  const fr = makeTempFrame();
  const maxTicks = 8000;
  for (let i = 0; i < maxTicks; i++) {
    if (P.countdown > 0) {
      env.step("N");
      continue;
    }
    frameAt(P.s + 4, fr);
    const steep = P.onRibbon(fr);
    let act = "W";
    if (!steep) {
      const targetYaw = tangentYaw(fr);
      // gentle centering offset toward x = 0
      const desiredYawOffset = Math.max(-0.42, Math.min(0.42, -P.x * 0.085));
      const err = wrapDelta(targetYaw + desiredYawOffset - P.heading);
      if (err > 0.03) act = "WL";
      else if (err < -0.03) act = "WR";
    }
    env.step(act);
    if (P.finished) break;
  }
  return { actions: env.actions.slice(), metrics: env.metrics(), stateHash: env.stateHash() };
}

function nextPadTarget(s) {
  const L = trackLen;
  const ws = ((s % L) + L) % L;
  let bestDist = Infinity;
  let bestLane = 0;
  for (let i = 0; i < pads.length; i += 2) {
    const ps = pads[i];
    const d = ((ps - ws) + L) % L;
    if (d < bestDist && d > 0.2) {
      bestDist = d;
      bestLane = pads[i + 1];
    }
  }
  return { dist: bestDist, lane: bestLane };
}

function scoreBeamNode(snap, targetDist) {
  const p = snap.player;
  if (p.finished) {
    // Prefer fastest finish time (lower raceTime -> huge higher score)
    return 1e9 - p.lastTime * 1e5 + snap.boostPadHits * 10 + snap.driftBoostCount * 10;
  }
  const absX = Math.abs(p.x);
  // Look ahead for upcoming boost pad guidance
  const pad = nextPadTarget(p.s);
  let padAlign = 0;
  if (pad.dist < 65) {
    padAlign = (1 - Math.abs(p.x - pad.lane) / 10) * (1 - pad.dist / 65) * 6.0;
  }

  // Encourage forward progress + speed + stored boost energy + charged drift
  const prog = p.dist;
  const speedTerm = p.speed * 0.52;
  const boostTerm = p.padBoost * 16.0 + p.exitBoost * 15.0;
  const chargeTerm = p.slide > 0 ? p.slideCharge * 11.5 : p.slideCharge * 4.0;
  const hitTerm = snap.boostPadHits * 14.0 + snap.driftBoostCount * 7.5;
  const edgePenalty = absX > 5.0 ? (absX - 5.0) * 18.0 : 0;

  return prog + speedTerm + boostTerm + chargeTerm + hitTerm + padAlign - edgePenalty;
}

function solveBeamMPC({
  beamWidth = 36,
  chunkTicks = 6,
  maxSteps = 1000,
} = {}) {
  const t0 = performance.now();
  const env = new UnicornDriftAdapter();
  const fr = makeTempFrame();
  const targetDist = trackLen * C.LAPS;

  // Countdown: 180 ticks of N (zero raceTime cost, car starts aligned with tangent)
  const prefix = [];
  while (P.countdown > 0) {
    env.step("N");
    prefix.push("N");
  }

  let beam = [{
    snap: env.snapshot(),
    actions: prefix,
    score: scoreBeamNode(env.snapshot(), targetDist),
  }];

  let winner = null;
  const CANDS = ["W", "WL", "WR", "WD", "WLD", "WRD"];

  for (let step = 0; step < maxSteps; step++) {
    const nextAll = [];
    for (let b = 0; b < beam.length; b++) {
      const node = beam[b];
      if (node.snap.player.finished) {
        if (!winner || node.snap.player.lastTime < winner.snap.player.lastTime) {
          winner = node;
        }
        nextAll.push(node);
        continue;
      }

      // Check local steep/loop state
      frameAt(node.snap.player.s, fr);
      const steep = P.onRibbon(fr);

      // Action menu: during steep vertical loops, only steer minimally or straight
      const menu = steep ? ["W", "WL", "WR"] : CANDS;

      for (let c = 0; c < menu.length; c++) {
        const act = menu[c];
        // Avoid pointless hop spam while already hopping & not sliding unless holding D
        if (act === "WD" && node.snap.player.hop > 0 && node.snap.player.slide > 0) continue;

        env.restore(node.snap);
        const added = [];
        let crashed = false;
        let finishedHere = false;
        for (let k = 0; k < chunkTicks; k++) {
          env.step(act);
          added.push(act);
          if (env.crashes > node.snap.crashes) {
            crashed = true;
            break;
          }
          if (P.finished) {
            finishedHere = true;
            break;
          }
        }
        if (crashed) continue;

        const snap = env.snapshot();
        const sc = scoreBeamNode(snap, targetDist);
        const child = {
          snap,
          actions: node.actions.concat(added),
          score: sc,
        };
        if (finishedHere) {
          if (!winner || snap.player.lastTime < winner.snap.player.lastTime) {
            winner = child;
          }
        }
        nextAll.push(child);
      }
    }

    if (nextAll.length === 0) break;
    nextAll.sort((a, b) => b.score - a.score);

    // Diversity bucketing: keep top by score while avoiding near-duplicate (x, drift) states
    const kept = [];
    const buckets = new Map();
    for (let i = 0; i < nextAll.length && kept.length < beamWidth; i++) {
      const n = nextAll[i];
      const p = n.snap.player;
      const xBin = Math.round(p.x * 1.0);
      const dBin = p.slide > 0 ? 1 : (p.hop > 0 ? 2 : 0);
      const hBin = Math.round(p.heading * 4.0);
      const key = `${xBin}|${dBin}|${hBin}`;
      const cnt = buckets.get(key) || 0;
      if (cnt < 2) {
        buckets.set(key, cnt + 1);
        kept.push(n);
      }
    }
    // Fill any remaining slots with best pure scores
    if (kept.length < beamWidth) {
      const seen = new Set(kept);
      for (let i = 0; i < nextAll.length && kept.length < beamWidth; i++) {
        if (!seen.has(nextAll[i])) kept.push(nextAll[i]);
      }
    }
    beam = kept;

    // Early stop once we have a finished winner AND the best unfinished node is way behind
    if (winner) {
      const minUnfinishedTime = beam.reduce(
        (mn, n) => n.snap.player.finished ? mn : Math.min(mn, n.snap.player.raceTime),
        Infinity
      );
      if (minUnfinishedTime > winner.snap.player.lastTime + 0.25) break;
    }
  }

  const chosen = winner || beam[0];
  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(3));
  env.restore(chosen.snap);
  return {
    actions: chosen.actions,
    metrics: env.metrics(),
    stateHash: env.stateHash(),
    searchElapsedSec: elapsedSec,
    beamWidth,
    chunkTicks,
  };
}

function doubleVerify(name, actions) {
  const r1 = replayActions(actions);
  const r2 = replayActions(actions);
  if (r1.stateHash !== r2.stateHash || r1.actionsSha256 !== r2.actionsSha256) {
    throw new Error(`Determinism mismatch for ${name}: ${r1.stateHash} vs ${r2.stateHash}`);
  }
  return r1;
}

function main() {
  console.log("Running baseline_noop...");
  const noop = runBaselineNoop();
  console.log("noop:", noop.metrics);

  console.log("Running baseline_gas_only...");
  const gas = runBaselineGasOnly();
  console.log("gas_only:", gas.metrics);

  console.log("Running baseline_p_follow...");
  const base = runBaselinePFollow();
  const baseVer = doubleVerify("baseline_p_follow", base.actions);
  console.log("baseline_p_follow:", baseVer.metrics, baseVer.stateHash);

  console.log("Running tas_mpc_beam...");
  const tas = solveBeamMPC({ beamWidth: 96, chunkTicks: 4, maxSteps: 1500 });
  const tasVer = doubleVerify("tas_mpc_beam", tas.actions);
  console.log("tas_mpc_beam:", tasVer.metrics, tasVer.stateHash, `search=${tas.searchElapsedSec}s`);

  const nowIso = new Date().toISOString();
  const baseReplay = {
    schema_version: "1.0",
    game_id: "ext_js_unicorn_drift",
    commit_sha: COMMIT_SHA,
    level_id: "rainbow_oval_2lap_0crash",
    rng_seed: 42,
    tick_rate_hz: TICK_HZ,
    actions: base.actions.slice(0, baseVer.executedTicks),
    final_score: baseVer.metrics.race_time_sec,
    frames_or_moves: baseVer.executedTicks,
    metric_label: "race_time_sec (lower is better)",
    higher_is_better: false,
    determinism_hash: baseVer.stateHash,
    agent_id: "baseline_p_follow",
    verified_at: nowIso,
    verified_double_run: true,
    notes: "Centerline P-controller follower with full gas, no drifting, 0 crashes.",
    extra: {
      ...baseVer.metrics,
      actions_sha256: baseVer.actionsSha256,
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
      drift_score_formula: "round(sum(abs(slip)*max(0,speed)*dt*10) + drift_boost_count*100)",
    },
  };

  const tasReplay = {
    schema_version: "1.0",
    game_id: "ext_js_unicorn_drift",
    commit_sha: COMMIT_SHA,
    level_id: "rainbow_oval_2lap_0crash",
    rng_seed: 42,
    tick_rate_hz: TICK_HZ,
    actions: tas.actions.slice(0, tasVer.executedTicks),
    final_score: tasVer.metrics.race_time_sec,
    frames_or_moves: tasVer.executedTicks,
    metric_label: "race_time_sec (lower is better)",
    higher_is_better: false,
    determinism_hash: tasVer.stateHash,
    agent_id: "tas_mpc_beam",
    verified_at: nowIso,
    verified_double_run: true,
    notes: "Rolling-horizon MPC / beam search (w=36, chunk=6t) exploiting drift-exit boosts and boost pads with 0-crash hard constraint.",
    extra: {
      ...tasVer.metrics,
      actions_sha256: tasVer.actionsSha256,
      baseline_race_time_sec: baseVer.metrics.race_time_sec,
      baseline_ticks: baseVer.executedTicks,
      time_delta_vs_baseline_sec: Number((tasVer.metrics.race_time_sec - baseVer.metrics.race_time_sec).toFixed(6)),
      tick_delta_vs_baseline: tasVer.executedTicks - baseVer.executedTicks,
      speedup_pct: Number((((baseVer.metrics.race_time_sec - tasVer.metrics.race_time_sec) / baseVer.metrics.race_time_sec) * 100).toFixed(2)),
      search_elapsed_sec: tas.searchElapsedSec,
      beam_width: tas.beamWidth,
      chunk_ticks: tas.chunkTicks,
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
      drift_score_formula: "round(sum(abs(slip)*max(0,speed)*dt*10) + drift_boost_count*100)",
    },
  };

  fs.writeFileSync(
    path.join(OUT_RUNS, "ext_js_unicorn_drift_baseline_p_follow_seed42.json"),
    JSON.stringify(baseReplay, null, 2) + "\n"
  );
  fs.writeFileSync(
    path.join(OUT_RUNS, "ext_js_unicorn_drift_tas_mpc_beam_seed42.json"),
    JSON.stringify(tasReplay, null, 2) + "\n"
  );

  const summary = {
    game_id: "ext_js_unicorn_drift",
    upstream_repo: UPSTREAM_REPO,
    commit_sha: COMMIT_SHA,
    license: UPSTREAM_LICENSE,
    tick_rate_hz: TICK_HZ,
    dt: DT,
    level_id: "rainbow_oval_2lap_0crash",
    track_len: Number(trackLen.toFixed(6)),
    laps: C.LAPS,
    target_dist: Number((trackLen * C.LAPS).toFixed(6)),
    boost_pads_per_lap: pads.length / 2,
    rng_isolation: "Math.random isolated to visual sparks (src/sparks.ts) and audio (src/audio.ts); stubbed cleanly to no-ops in headless core.",
    type_stripping: "Node v22 native node:module stripTypeScriptTypes (mode: 'strip'), zero npm devDependencies.",
    verified_double_run: true,
    runs: {
      baseline_noop: {
        finished: noop.metrics.finished,
        ticks: noop.metrics.ticks,
        dist: noop.metrics.dist,
        crashes: noop.metrics.crashes,
        determinism_hash: noop.stateHash,
      },
      baseline_gas_only: {
        finished: gas.metrics.finished,
        ticks: gas.metrics.ticks,
        dist: gas.metrics.dist,
        crashes: gas.metrics.crashes,
        determinism_hash: gas.stateHash,
      },
      baseline_p_follow: {
        ...baseVer.metrics,
        determinism_hash: baseVer.stateHash,
        actions_sha256: baseVer.actionsSha256,
        replay_file: "submissions/runs/ext_js_unicorn_drift_baseline_p_follow_seed42.json",
      },
      tas_mpc_beam: {
        ...tasVer.metrics,
        determinism_hash: tasVer.stateHash,
        actions_sha256: tasVer.actionsSha256,
        time_delta_vs_baseline_sec: tasReplay.extra.time_delta_vs_baseline_sec,
        tick_delta_vs_baseline: tasReplay.extra.tick_delta_vs_baseline,
        speedup_pct: tasReplay.extra.speedup_pct,
        search_elapsed_sec: tas.searchElapsedSec,
        replay_file: "submissions/runs/ext_js_unicorn_drift_tas_mpc_beam_seed42.json",
      },
    },
    verified_at: nowIso,
  };
  fs.writeFileSync(path.join(OUT_ADAPTER, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log("=== SUMMARY SAVED ===");
  console.log(JSON.stringify(summary.runs, null, 2));
}

main();
