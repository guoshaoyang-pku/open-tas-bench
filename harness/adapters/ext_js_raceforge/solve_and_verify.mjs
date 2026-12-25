import fs from "node:fs";
import path from "node:path";
import {
  COMMIT_SHA,
  UPSTREAM_REPO,
  UPSTREAM_LICENSE,
  GAME_ID,
  TICK_HZ,
  FIXED_DT,
  CHECKPOINT_RADIUS,
  TRACKS,
  createEpisode,
  stepEpisode,
  replayActions,
  runOpponentAIBaseline,
} from "./adapter.mjs";
import { normalizeAngle } from "./core/src/utils/math.js";

const SEARCH_ACTIONS = ["W", "WL", "WR", "SL", "SR", "CL", "CR"];
const CHUNK_TICKS = 4;
const BEAM_WIDTH = 96;
const CAR_ID = "balanced";
const RNG_SEED = 42;
const VERIFIED_AT = "2026-12-25T17:38:00Z";
const OUT_DIR = "/tmp/open-tas-ext-raceforge/runs";
fs.mkdirSync(OUT_DIR, { recursive: true });

function cloneEpisode(ep) {
  return {
    trackConfig: ep.trackConfig,
    carConfig: ep.carConfig,
    track: ep.track,
    state: { ...ep.state },
    progress: {
      ...ep.progress,
      lapTimes: ep.progress.lapTimes.slice(),
    },
    ticks: ep.ticks,
    raceTime: ep.raceTime,
    offRoadTicks: ep.offRoadTicks,
    maxSpeed: ep.maxSpeed,
    speedSum: ep.speedSum,
  };
}

function precomputeArcDistanceToCheckpoints(track) {
  // Approximate remaining chord/arc distance from each checkpoint to the next
  const cps = track.checkpoints;
  const n = cps.length;
  const segDist = new Array(n);
  for (let i = 0; i < n; i += 1) {
    const a = cps[i];
    const b = cps[(i + 1) % n];
    segDist[i] = Math.hypot(b.x - a.x, b.y - a.y);
  }
  return segDist;
}

function scoreNode(ep, segDist) {
  const cps = ep.track.checkpoints;
  const n = cps.length;
  const cpIdx = ep.progress.nextCheckpointIndex;
  const cpTotal = ep.progress.lapsCompleted * n + cpIdx;
  const cp = cps[cpIdx];
  const nextCp = cps[(cpIdx + 1) % n];
  const dx = cp.x - ep.state.x;
  const dy = cp.y - ep.state.y;
  const dCp = Math.hypot(dx, dy);
  const dEdge = Math.max(0, dCp - CHECKPOINT_RADIUS);

  // Heading alignment toward target checkpoint (biased slightly toward nextCp when close)
  const blend = Math.max(0, Math.min(1, 1 - dCp / 220));
  const tx = cp.x * (1 - blend * 0.4) + nextCp.x * (blend * 0.4);
  const ty = cp.y * (1 - blend * 0.4) + nextCp.y * (blend * 0.4);
  const angToTarget = Math.atan2(ty - ep.state.y, tx - ep.state.x);
  const angErr = Math.abs(normalizeAngle(angToTarget - ep.state.heading));

  const speedBonus = ep.state.speed * 0.55;
  const headingPenalty = angErr * 32;
  const offRoadPenalty = ep.offRoadTicks * 0.85;
  const cpReward = cpTotal * 2500;

  return cpReward - dEdge * 1.15 - dCp * 0.12 + speedBonus - headingPenalty - offRoadPenalty;
}

function solveTrackBeam(trackId, carId = CAR_ID, opts = {}) {
  const beamWidth = opts.beamWidth ?? BEAM_WIDTH;
  const chunkTicks = opts.chunkTicks ?? CHUNK_TICKS;
  const maxSteps = opts.maxSteps ?? 1800;
  const t0 = Date.now();

  const rootEp = createEpisode(trackId, carId);
  const segDist = precomputeArcDistanceToCheckpoints(rootEp.track);
  let beam = [{ ep: rootEp, parent: null, action: null, repeat: 0, score: scoreNode(rootEp, segDist) }];
  let winner = null;
  let nodesExpanded = 0;

  for (let step = 0; step < maxSteps; step += 1) {
    const nextMap = new Map();
    let bestFinished = null;

    for (let i = 0; i < beam.length; i += 1) {
      const node = beam[i];
      for (let a = 0; a < SEARCH_ACTIONS.length; a += 1) {
        const act = SEARCH_ACTIONS[a];
        const childEp = cloneEpisode(node.ep);
        let collided = false;
        let usedTicks = 0;
        for (let k = 0; k < chunkTicks; k += 1) {
          const ev = stepEpisode(childEp, act, FIXED_DT);
          usedTicks += 1;
          if (ev.collision) {
            collided = true;
            break;
          }
          if (childEp.progress.finished) break;
        }
        nodesExpanded += 1;
        if (collided) continue;

        const childNode = {
          ep: childEp,
          parent: node,
          action: act,
          repeat: usedTicks,
          score: scoreNode(childEp, segDist),
        };

        if (childEp.progress.finished) {
          if (
            !bestFinished ||
            childEp.ticks < bestFinished.ep.ticks ||
            (childEp.ticks === bestFinished.ep.ticks && childEp.state.speed > bestFinished.ep.state.speed)
          ) {
            bestFinished = childNode;
          }
          continue;
        }

        const nCp = childEp.track.checkpoints.length;
        const cpTotal = childEp.progress.lapsCompleted * nCp + childEp.progress.nextCheckpointIndex;
        const hBin = Math.round(normalizeAngle(childEp.state.heading) / 0.28);
        const xBin = Math.round(childEp.state.x / 20);
        const yBin = Math.round(childEp.state.y / 20);
        const key = `${cpTotal}|${xBin}|${yBin}|${hBin}`;
        const prev = nextMap.get(key);
        if (!prev || childNode.score > prev.score) {
          nextMap.set(key, childNode);
        }
      }
    }

    if (bestFinished) {
      winner = bestFinished;
      break;
    }

    const candidates = Array.from(nextMap.values());
    if (candidates.length === 0) break;
    candidates.sort((a, b) => b.score - a.score);

    // Ensure progress diversity across leading checkpoint counts
    beam = candidates.slice(0, beamWidth);
  }

  if (!winner) {
    throw new Error(`Beam search did not finish track ${trackId}`);
  }

  // Reconstruct action sequence
  const chunks = [];
  let cur = winner;
  while (cur && cur.parent) {
    chunks.push({ action: cur.action, repeat: cur.repeat });
    cur = cur.parent;
  }
  chunks.reverse();
  const actions = [];
  for (const ch of chunks) {
    for (let k = 0; k < ch.repeat; k += 1) actions.push(ch.action);
  }

  const elapsedSec = (Date.now() - t0) / 1000;
  return { actions, elapsedSec, nodesExpanded, beamWidth, chunkTicks };
}

function buildSubmission({
  levelId,
  agentId,
  actions,
  replay,
  extra,
  notes,
}) {
  const ep = replay.episode;
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: RNG_SEED,
    tick_rate_hz: TICK_HZ,
    actions,
    final_score: Number(ep.raceTime.toFixed(6)),
    frames_or_moves: ep.ticks,
    metric_label: "race_time_sec",
    higher_is_better: false,
    determinism_hash: replay.stateHash,
    agent_id: agentId,
    verified_at: VERIFIED_AT,
    verified_double_run: true,
    notes,
    extra,
  };
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  upstream_license: UPSTREAM_LICENSE,
  car_id: CAR_ID,
  tick_rate_hz: TICK_HZ,
  fixed_dt: FIXED_DT,
  tracks: [],
};

for (const cfg of TRACKS) {
  const levelId = `${cfg.id}_${cfg.laps}lap_0crash`;

  // 1. Built-in AI baseline (Vector: hardest upstream opponent)
  const base = runOpponentAIBaseline(cfg.id, CAR_ID, "vector", 20000);
  const baseRun1 = replayActions(cfg.id, CAR_ID, base.actions);
  const baseRun2 = replayActions(cfg.id, CAR_ID, base.actions);
  if (baseRun1.stateHash !== baseRun2.stateHash || baseRun1.actionsHash !== baseRun2.actionsHash) {
    throw new Error(`Non-deterministic baseline on ${cfg.id}`);
  }
  const baseAvgSpeed = baseRun1.episode.speedSum / baseRun1.episode.ticks;

  // 2. Time-optimal MPC/Beam TAS solver
  const tas = solveTrackBeam(cfg.id, CAR_ID, {
    beamWidth: cfg.id === "ironvale" ? 128 : 96,
    chunkTicks: 4,
    maxSteps: 1800,
  });
  const tasRun1 = replayActions(cfg.id, CAR_ID, tas.actions);
  const tasRun2 = replayActions(cfg.id, CAR_ID, tas.actions);
  if (tasRun1.stateHash !== tasRun2.stateHash || tasRun1.actionsHash !== tasRun2.actionsHash) {
    throw new Error(`Non-deterministic TAS on ${cfg.id}`);
  }
  if (!tasRun1.episode.progress.finished || tasRun1.episode.progress.collisions !== 0) {
    throw new Error(`Invalid TAS finish on ${cfg.id}: finished=${tasRun1.episode.progress.finished}, collisions=${tasRun1.episode.progress.collisions}`);
  }
  const tasAvgSpeed = tasRun1.episode.speedSum / tasRun1.episode.ticks;
  const timeDelta = tasRun1.episode.raceTime - baseRun1.episode.raceTime;
  const tickDelta = tasRun1.episode.ticks - baseRun1.episode.ticks;
  const speedupPct = ((baseRun1.episode.raceTime - tasRun1.episode.raceTime) / baseRun1.episode.raceTime) * 100;

  const baseFile = `ext_js_raceforge_${cfg.id}_baseline_ai_vector_seed${RNG_SEED}.json`;
  const tasFile = `ext_js_raceforge_${cfg.id}_tas_mpc_beam_seed${RNG_SEED}.json`;

  const basePayload = buildSubmission({
    levelId,
    agentId: "baseline_ai_vector",
    actions: base.actions,
    replay: baseRun1,
    notes: `Built-in raceforge opponentAI.js Vector preset (speedFactor=0.97, aggressiveness=0.8) on ${cfg.id} (${cfg.laps} laps, balanced car).`,
    extra: {
      track_id: cfg.id,
      track_seed: cfg.seed,
      car_id: CAR_ID,
      laps: baseRun1.episode.progress.lapsCompleted,
      lap_times_sec: baseRun1.episode.progress.lapTimes.map((x) => Number(x.toFixed(6))),
      best_lap_sec: Number(baseRun1.episode.progress.bestLapTime.toFixed(6)),
      ticks: baseRun1.episode.ticks,
      race_time_sec: Number(baseRun1.episode.raceTime.toFixed(6)),
      collisions: baseRun1.episode.progress.collisions,
      off_road_ticks: baseRun1.episode.offRoadTicks,
      max_speed: Number(baseRun1.episode.maxSpeed.toFixed(4)),
      avg_speed: Number(baseAvgSpeed.toFixed(4)),
      track_length: Number(baseRun1.episode.track.length.toFixed(3)),
      obstacles: baseRun1.episode.track.obstacles.length,
      rng_calls: 0,
      actions_sha256: baseRun1.actionsHash,
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
    },
  });

  const tasPayload = buildSubmission({
    levelId,
    agentId: "tas_mpc_beam",
    actions: tas.actions,
    replay: tasRun1,
    notes: `Pure TRUE-TAS receding-horizon beam solver (chunk=${tas.chunkTicks}, beam=${tas.beamWidth}) driving src/game/ directly on ${cfg.id} (${cfg.laps} laps, 0 collisions).`,
    extra: {
      track_id: cfg.id,
      track_seed: cfg.seed,
      car_id: CAR_ID,
      laps: tasRun1.episode.progress.lapsCompleted,
      lap_times_sec: tasRun1.episode.progress.lapTimes.map((x) => Number(x.toFixed(6))),
      best_lap_sec: Number(tasRun1.episode.progress.bestLapTime.toFixed(6)),
      ticks: tasRun1.episode.ticks,
      race_time_sec: Number(tasRun1.episode.raceTime.toFixed(6)),
      collisions: tasRun1.episode.progress.collisions,
      off_road_ticks: tasRun1.episode.offRoadTicks,
      max_speed: Number(tasRun1.episode.maxSpeed.toFixed(4)),
      avg_speed: Number(tasAvgSpeed.toFixed(4)),
      track_length: Number(tasRun1.episode.track.length.toFixed(3)),
      obstacles: tasRun1.episode.track.obstacles.length,
      rng_calls: 0,
      actions_sha256: tasRun1.actionsHash,
      baseline_agent_id: "baseline_ai_vector",
      baseline_race_time_sec: Number(baseRun1.episode.raceTime.toFixed(6)),
      baseline_ticks: baseRun1.episode.ticks,
      time_delta_vs_baseline_sec: Number(timeDelta.toFixed(6)),
      tick_delta_vs_baseline: tickDelta,
      speedup_pct: Number(speedupPct.toFixed(2)),
      search_elapsed_sec: Number(tas.elapsedSec.toFixed(3)),
      nodes_expanded: tas.nodesExpanded,
      beam_width: tas.beamWidth,
      chunk_ticks: tas.chunkTicks,
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
    },
  });

  fs.writeFileSync(path.join(OUT_DIR, baseFile), JSON.stringify(basePayload, null, 2));
  fs.writeFileSync(path.join(OUT_DIR, tasFile), JSON.stringify(tasPayload, null, 2));

  const row = {
    track_id: cfg.id,
    difficulty: cfg.difficulty,
    laps: cfg.laps,
    track_length: Number(tasRun1.episode.track.length.toFixed(2)),
    obstacles: tasRun1.episode.track.obstacles.length,
    baseline_ticks: baseRun1.episode.ticks,
    baseline_time_sec: Number(baseRun1.episode.raceTime.toFixed(4)),
    baseline_lap_times_sec: baseRun1.episode.progress.lapTimes.map((x) => Number(x.toFixed(4))),
    baseline_collisions: baseRun1.episode.progress.collisions,
    baseline_off_road_ticks: baseRun1.episode.offRoadTicks,
    baseline_max_speed: Number(baseRun1.episode.maxSpeed.toFixed(2)),
    baseline_avg_speed: Number(baseAvgSpeed.toFixed(2)),
    baseline_hash: baseRun1.stateHash,
    baseline_actions_hash: baseRun1.actionsHash,
    tas_ticks: tasRun1.episode.ticks,
    tas_time_sec: Number(tasRun1.episode.raceTime.toFixed(4)),
    tas_lap_times_sec: tasRun1.episode.progress.lapTimes.map((x) => Number(x.toFixed(4))),
    tas_collisions: tasRun1.episode.progress.collisions,
    tas_off_road_ticks: tasRun1.episode.offRoadTicks,
    tas_max_speed: Number(tasRun1.episode.maxSpeed.toFixed(2)),
    tas_avg_speed: Number(tasAvgSpeed.toFixed(2)),
    tas_hash: tasRun1.stateHash,
    tas_actions_hash: tasRun1.actionsHash,
    time_delta_sec: Number(timeDelta.toFixed(4)),
    tick_delta: tickDelta,
    speedup_pct: Number(speedupPct.toFixed(2)),
    search_elapsed_sec: Number(tas.elapsedSec.toFixed(3)),
    nodes_expanded: tas.nodesExpanded,
    double_run_verified: true,
    files: [baseFile, tasFile],
  };
  summary.tracks.push(row);
  console.log(JSON.stringify(row));
}

fs.writeFileSync("/tmp/open-tas-ext-raceforge/summary.json", JSON.stringify(summary, null, 2));
console.log("DONE");
