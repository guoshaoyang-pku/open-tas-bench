#!/usr/bin/env node
/**
 * Deterministic Node CLI harness & TAS solver for craigoley/neon-drift (MIT).
 * Uses the unmodified pure sim core (bundled from src/game/ via rolldown).
 * Zero Math.random(), zero Date.now()/performance.now() inside sim/search.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import * as core from "./core.mjs";

const GAME_ID = "ext_js_craigoley_neon_drift";
const COMMIT_SHA = "ee932cbcdd71";
const UPSTREAM_REPO = "https://github.com/craigoley/neon-drift";
const TICK_RATE_HZ = 60;
const DT = core.TIMESTEP;

const STEER_MAP = {
  L: -1.0,
  l: -0.5,
  N: 0.0,
  r: 0.5,
  R: 1.0,
};

const ACTION_TOKENS = ["L", "l", "N", "r", "R"];

function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function decodeAction(tok) {
  let deploySlowMo = false;
  let key = tok;
  if (tok.endsWith("+S")) {
    deploySlowMo = true;
    key = tok.slice(0, -2);
  }
  const steer = STEER_MAP[key];
  if (steer === undefined) {
    throw new Error(`Invalid action token: ${tok}`);
  }
  return { steer, deploySlowMo, restart: false };
}

function cloneRng(r) {
  const out = Object.create(Object.getPrototypeOf(r));
  out.state = r.state;
  return out;
}

function cloneState(s) {
  return {
    phase: s.phase,
    seed: s.seed,
    rng: cloneRng(s.rng),
    time: s.time,
    distance: s.distance,
    vehicle: {
      lateral: s.vehicle.lateral,
      lateralVel: s.vehicle.lateralVel,
      speed: s.vehicle.speed,
      boostTimer: s.vehicle.boostTimer,
    },
    road: {
      segments: s.road.segments.map((seg) => ({
        index: seg.index,
        start: seg.start,
        curve: seg.curve,
      })),
      seed: s.road.seed,
      spawned: s.road.spawned,
      recycled: s.road.recycled,
    },
    traffic: {
      pool: s.traffic.pool.map((o) => ({
        active: o.active,
        id: o.id,
        kind: o.kind,
        lateral: o.lateral,
        laneOffset: o.laneOffset,
        sway: o.sway,
        swayPhase: o.swayPhase,
        openingHalfWidth: o.openingHalfWidth,
        consumed: o.consumed,
        distance: o.distance,
        speed: o.speed,
        passed: o.passed,
      })),
      sinceSpawn: s.traffic.sinceSpawn,
      nextId: s.traffic.nextId,
      spawned: s.traffic.spawned,
      culled: s.traffic.culled,
      nextBand: s.traffic.nextBand,
    },
    powerups: {
      pool: s.powerups.pool.map((p) => ({ ...p })),
      rng: cloneRng(s.powerups.rng),
      effects: { ...s.powerups.effects },
      sinceSpawn: s.powerups.sinceSpawn,
      nextId: s.powerups.nextId,
      spawned: s.powerups.spawned,
      culled: s.powerups.culled,
      collected: s.powerups.collected,
      nextBand: s.powerups.nextBand,
    },
    biome: { ...s.biome },
    milestones: {
      nextIndex: s.milestones.nextIndex,
      lastBiomeFrom: s.milestones.lastBiomeFrom,
      progress: { ...s.milestones.progress },
      done: { ...s.milestones.done },
    },
    score: { ...s.score },
    slalomScore: { ...s.slalomScore },
    lives: s.lives,
    mpRace: s.mpRace,
    handling: s.handling,
    scoring: s.scoring,
    slowMo: s.slowMo,
    mode: s.mode,
    startBiome: s.startBiome,
    runStats: { ...s.runStats },
    lastEvents: { ...s.lastEvents },
  };
}

function makeFresh(seed) {
  return core.startRun(
    core.createGameState(seed),
    undefined,
    undefined,
    seed,
    undefined,
    core.GameMode.Classic,
  );
}

function stateSnapshot(s, ticks, crashes, shieldBlocks, rampBoosts) {
  return {
    phase: s.phase,
    seed: s.seed,
    ticks,
    time: Number(s.time.toFixed(6)),
    distance: Number(s.distance.toFixed(6)),
    score: Number(s.score.score.toFixed(4)),
    combo: s.score.combo,
    peak_combo: s.score.peakCombo,
    combo_timer: Number(s.score.comboTimer.toFixed(4)),
    near_misses: s.score.nearMisses,
    crashes,
    hp: s.phase === core.Phase.Crashed ? 0 : 1,
    shield_active: s.powerups.effects.shield,
    shield_blocks: shieldBlocks,
    shields_collected: s.runStats.shields,
    slow_mos_deployed: s.runStats.slowMosDeployed,
    slow_mo_charges: s.powerups.effects.slowMoCharges,
    score_boost_timer: Number(s.powerups.effects.scoreBoostTimer.toFixed(4)),
    powerups_collected: s.powerups.collected,
    powerups_spawned: s.powerups.spawned,
    ramp_boosts: rampBoosts,
    traffic_spawned: s.traffic.spawned,
    traffic_culled: s.traffic.culled,
    final_speed: Number(s.vehicle.speed.toFixed(4)),
    vehicle_lateral: Number(s.vehicle.lateral.toFixed(6)),
    vehicle_lateral_vel: Number(s.vehicle.lateralVel.toFixed(6)),
    rng_state: s.rng.getState(),
    powerups_rng_state: s.powerups.rng.getState(),
  };
}

function runReplay(seed, actions) {
  const s = makeFresh(seed);
  let shieldBlocks = 0;
  let rampBoosts = 0;
  let maxSpeed = s.vehicle.speed;
  let ticks = 0;

  for (let i = 0; i < actions.length; i++) {
    if (s.phase !== core.Phase.Playing) break;
    const intent = decodeAction(actions[i]);
    core.update(s, intent, DT);
    ticks++;
    if (s.lastEvents.shieldBlocked) shieldBlocks++;
    if (s.lastEvents.rampBoosts) rampBoosts += s.lastEvents.rampBoosts;
    if (s.vehicle.speed > maxSpeed) maxSpeed = s.vehicle.speed;
  }

  const crashes = s.phase === core.Phase.Crashed ? 1 : 0;
  const actionsSha = sha256(JSON.stringify(actions));
  const snap = stateSnapshot(s, ticks, crashes, shieldBlocks, rampBoosts);
  snap.max_speed = Number(maxSpeed.toFixed(4));
  snap.actions_sha256 = actionsSha;
  const detHash = sha256(JSON.stringify(snap));

  return { state: s, snap, detHash, actionsSha, ticks };
}

function runBaseline(seed, horizon) {
  const s = makeFresh(seed);
  const actions = [];

  for (let t = 0; t < horizon; t++) {
    if (s.phase !== core.Phase.Playing) break;
    const center = core.roadCenterAt(seed, s.distance);
    let targetLat = center;

    let nearest = null;
    let bestAhead = Infinity;
    for (const o of s.traffic.pool) {
      if (!o.active || o.kind === core.ObstacleKind.Ramp) continue;
      const ahead = o.distance - s.distance;
      if (ahead > -2 && ahead < 130 && ahead < bestAhead) {
        bestAhead = ahead;
        nearest = o;
      }
    }

    if (nearest) {
      if (nearest.kind === core.ObstacleKind.Gate) {
        targetLat = nearest.lateral;
      } else {
        const halfClear = 3.6;
        if (Math.abs(s.vehicle.lateral - nearest.lateral) < halfClear) {
          const leftRoom = nearest.lateral - (center - core.ROAD.halfWidth);
          const rightRoom = center + core.ROAD.halfWidth - nearest.lateral;
          targetLat =
            rightRoom >= leftRoom
              ? Math.min(center + core.ROAD.halfWidth - 1.5, nearest.lateral + halfClear + 0.5)
              : Math.max(center - core.ROAD.halfWidth + 1.5, nearest.lateral - halfClear - 0.5);
        }
      }
    }

    const err = targetLat - s.vehicle.lateral;
    let tok = "N";
    if (err < -1.2) tok = "L";
    else if (err < -0.3) tok = "l";
    else if (err > 1.2) tok = "R";
    else if (err > 0.3) tok = "r";

    actions.push(tok);
    core.update(s, decodeAction(tok), DT);
  }

  return actions;
}

function evalState(s, shieldBlocks, rampBoosts) {
  if (s.phase === core.Phase.Crashed) {
    return -1e9 + s.distance * 10 + s.score.score;
  }

  const ef = s.powerups.effects;
  const center = core.roadCenterAt(s.seed, s.distance);
  const relLat = s.vehicle.lateral - center;

  let val = s.score.score;
  val += s.score.combo * 180;
  val += s.score.comboTimer * s.score.combo * 22;
  val += s.score.nearMisses * 100;

  val += s.distance * 0.4;
  val += s.vehicle.speed * 3.0;
  val += s.vehicle.boostTimer * 280;

  val += ef.scoreBoostTimer * 420;
  val += ef.shield ? 650 : 0;
  val += ef.invulnTimer * 150;
  val += ef.magnetTimer * 90;
  val += ef.slowMoCharges * 120;
  val += rampBoosts * 260;
  val += shieldBlocks * 180;

  const margin = core.ROAD.halfWidth - Math.abs(relLat);
  if (margin < 1.2) val -= (1.2 - margin) * 140;

  for (const p of s.powerups.pool) {
    if (!p.active) continue;
    const ahead = p.distance - s.distance;
    if (ahead > 0 && ahead < 160) {
      const distLat = Math.abs(p.lateral - s.vehicle.lateral);
      const w =
        p.kind === core.PowerupKind.ScoreBoost
          ? 280
          : p.kind === core.PowerupKind.Shield
          ? ef.shield
            ? 30
            : 180
          : p.kind === core.PowerupKind.SlowMo
          ? 50
          : 120;
      val += (w * Math.max(0, 1 - distLat / 14)) / (1 + ahead * 0.015);
    }
  }
  for (const o of s.traffic.pool) {
    if (!o.active) continue;
    const ahead = o.distance - s.distance;
    if (ahead <= 0 || ahead > 140) continue;
    if (o.kind === core.ObstacleKind.Ramp) {
      const distLat = Math.abs(o.lateral - s.vehicle.lateral);
      val += (280 * Math.max(0, 1 - distLat / 12)) / (1 + ahead * 0.015);
    } else if (o.kind === core.ObstacleKind.Gate) {
      const distLat = Math.abs(o.lateral - s.vehicle.lateral);
      if (distLat > o.openingHalfWidth - 0.6) {
        val -= (distLat * 24) / (1 + ahead * 0.03);
      }
    }
  }

  return val;
}

function runTasBeam(seed, horizon, beamWidth = 48, chunkTicks = 6, lookaheadSteps = 1) {
  const initState = makeFresh(seed);
  let beam = [
    {
      state: initState,
      actions: [],
      shieldBlocks: 0,
      rampBoosts: 0,
      val: evalState(initState, 0, 0),
    },
  ];

  let t = 0;
  while (t < horizon) {
    const stepLen = Math.min(chunkTicks, horizon - t);
    const nextBeam = [];

    for (const node of beam) {
      if (node.state.phase !== core.Phase.Playing) {
        nextBeam.push(node);
        continue;
      }

      for (const tok of ACTION_TOKENS) {
        const s = cloneState(node.state);
        let sb = node.shieldBlocks;
        let rb = node.rampBoosts;
        let crashed = false;
        const chunkActs = [];

        for (let k = 0; k < stepLen; k++) {
          if (s.phase !== core.Phase.Playing) {
            crashed = true;
            break;
          }
          chunkActs.push(tok);
          core.update(s, decodeAction(tok), DT);
          if (s.lastEvents.shieldBlocked) sb++;
          if (s.lastEvents.rampBoosts) rb += s.lastEvents.rampBoosts;
        }

        if (crashed || s.phase === core.Phase.Crashed) {
          nextBeam.push({
            state: s,
            actions: node.actions.concat(chunkActs),
            shieldBlocks: sb,
            rampBoosts: rb,
            val: evalState(s, sb, rb),
          });
        } else {
          let peekPenalty = 0;
          if (lookaheadSteps > 0 && t + stepLen < horizon) {
            const p = cloneState(s);
            let alive = true;
            for (let m = 0; m < lookaheadSteps * chunkTicks; m++) {
              core.update(p, { steer: 0, deploySlowMo: false, restart: false }, DT);
              if (p.phase === core.Phase.Crashed) {
                alive = false;
                break;
              }
            }
            if (!alive) peekPenalty = 450;
          }

          nextBeam.push({
            state: s,
            actions: node.actions.concat(chunkActs),
            shieldBlocks: sb,
            rampBoosts: rb,
            val: evalState(s, sb, rb) - peekPenalty,
          });
        }
      }
    }

    nextBeam.sort((a, b) => b.val - a.val);

    const selected = [];
    const buckets = new Map();
    const maxPerBucket = Math.max(2, Math.floor(beamWidth / 6));

    for (const cand of nextBeam) {
      if (selected.length >= beamWidth) break;
      const latBucket = Math.round(cand.state.vehicle.lateral / 1.4);
      const comboBucket = Math.floor(cand.state.score.combo);
      const key = `${latBucket}:${comboBucket}:${cand.state.powerups.effects.shield ? 1 : 0}`;
      const cnt = buckets.get(key) ?? 0;
      if (cnt < maxPerBucket) {
        selected.push(cand);
        buckets.set(key, cnt + 1);
      }
    }
    if (selected.length < beamWidth) {
      const seen = new Set(selected);
      for (const cand of nextBeam) {
        if (selected.length >= beamWidth) break;
        if (!seen.has(cand)) selected.push(cand);
      }
    }

    beam = selected;
    t += stepLen;
    if (beam.every((n) => n.state.phase !== core.Phase.Playing)) break;
  }

  const alive = beam.filter((n) => n.state.phase === core.Phase.Playing);
  const pool = alive.length > 0 ? alive : beam;
  pool.sort((a, b) => b.state.score.score - a.state.score.score);
  return pool[0].actions;
}

function buildSubmission({ seed, horizon, agentId, actions, notes, extra }) {
  const r1 = runReplay(seed, actions);
  const r2 = runReplay(seed, actions);
  const verified =
    r1.detHash === r2.detHash &&
    r1.actionsSha === r2.actionsSha &&
    r1.snap.rng_state === r2.snap.rng_state &&
    r1.snap.powerups_rng_state === r2.snap.powerups_rng_state;

  if (!verified) {
    throw new Error(`DETERMINISM FAILURE seed=${seed}: ${r1.detHash} vs ${r2.detHash}`);
  }

  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: `classic_${horizon}t_60hz`,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: r1.snap.score,
    frames_or_moves: r1.ticks,
    metric_label: "score (higher is better)",
    higher_is_better: true,
    determinism_hash: r1.detHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      ...r1.snap,
      horizon_ticks: horizon,
      completed_horizon: r1.ticks === horizon && r1.snap.phase === core.Phase.Playing,
      sim_math_version: core.SIM_MATH_VERSION,
      rng_calls: 0,
      upstream_repo: UPSTREAM_REPO,
      upstream_license: "MIT",
      action_encoding: "L=-1,l=-0.5,N=0,r=+0.5,R=+1 (+S deploys slow-mo)",
      ...extra,
    },
  };
}

function parseArgs(argv) {
  const args = {
    mode: "tas",
    seed: 42,
    horizon: 3600,
    beam: 48,
    chunk: 6,
    lookahead: 1,
    out: null,
    actionsFile: null,
    agentId: null,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--mode") args.mode = argv[++i];
    else if (a === "--seed") args.seed = Number(argv[++i]);
    else if (a === "--horizon") args.horizon = Number(argv[++i]);
    else if (a === "--beam") args.beam = Number(argv[++i]);
    else if (a === "--chunk") args.chunk = Number(argv[++i]);
    else if (a === "--lookahead") args.lookahead = Number(argv[++i]);
    else if (a === "--out") args.out = argv[++i];
    else if (a === "--actions") args.actionsFile = argv[++i];
    else if (a === "--agent") args.agentId = argv[++i];
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv);
  let actions;
  let agentId = args.agentId;
  let notes = "";
  const extra = {};

  if (args.mode === "baseline") {
    actions = runBaseline(args.seed, args.horizon);
    agentId = agentId || "baseline_lane_avoid";
    notes = `Deterministic center-tracking & nearest-obstacle avoidance baseline on classic mode (${args.horizon} ticks @ 60 Hz).`;
  } else if (args.mode === "tas") {
    const t0 = Date.now();
    actions = runTasBeam(args.seed, args.horizon, args.beam, args.chunk, args.lookahead);
    const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(3));
    agentId = agentId || `tas_beam_w${args.beam}_c${args.chunk}`;
    notes = `Rolling-horizon beam search (w=${args.beam}, chunk=${args.chunk}t, lookahead=${args.lookahead}) exploiting near-miss combo chaining, score-boost powerups, ramps, and shields.`;
    extra.beam_width = args.beam;
    extra.chunk_ticks = args.chunk;
    extra.lookahead_chunks = args.lookahead;
    extra.search_elapsed_sec = elapsedSec;
  } else if (args.mode === "replay") {
    const raw = JSON.parse(fs.readFileSync(args.actionsFile, "utf8"));
    actions = Array.isArray(raw) ? raw : raw.actions;
    agentId = agentId || raw.agent_id || "replay";
    notes = `Double-run determinism replay verification from ${path.basename(args.actionsFile)}.`;
  } else {
    throw new Error(`Unknown mode: ${args.mode}`);
  }

  const sub = buildSubmission({
    seed: args.seed,
    horizon: args.horizon,
    agentId,
    actions,
    notes,
    extra,
  });

  if (args.out) {
    fs.mkdirSync(path.dirname(args.out), { recursive: true });
    fs.writeFileSync(args.out, JSON.stringify(sub, null, 2) + "\n");
  }

  console.log(
    JSON.stringify(
      {
        game_id: sub.game_id,
        seed: sub.rng_seed,
        agent_id: sub.agent_id,
        phase: sub.extra.phase,
        ticks: sub.frames_or_moves,
        horizon: args.horizon,
        score: sub.final_score,
        distance: sub.extra.distance,
        peak_combo: sub.extra.peak_combo,
        near_misses: sub.extra.near_misses,
        crashes: sub.extra.crashes,
        shields_collected: sub.extra.shields_collected,
        shield_blocks: sub.extra.shield_blocks,
        ramp_boosts: sub.extra.ramp_boosts,
        powerups_collected: sub.extra.powerups_collected,
        verified_double_run: sub.verified_double_run,
        determinism_hash: sub.determinism_hash,
        actions_sha256: sub.extra.actions_sha256,
        search_elapsed_sec: sub.extra.search_elapsed_sec ?? 0,
      },
      null,
      2,
    ),
  );
}

main();
