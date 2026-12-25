#!/usr/bin/env node
/**
 * Deterministic TAS Solver v2 for craigoley/neon-drift (MIT).
 * Optimizes ramp chaining, ScoreBoost (2x) uptime, shield/magnet pickups,
 * 10x combo maintenance, and close graze/near-miss bonuses with 0 crashes.
 * Zero Math.random(), zero Date.now()/performance.now() inside sim/search.
 * Never alters physics — imports unmodified ./core.mjs.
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

const PROFILES = {
  balanced: {
    comboW: 600,
    comboTimerW: 80,
    comboDropPenalty: 12000,
    nearMissW: 160,
    grazeBonusW: 450,
    distW: 1.2,
    speedW: 8.0,
    boostTimerW: 700,
    scoreBoostTimerW: 1500,
    scoreBoostPickupBase: 900,
    shieldW: 800,
    invulnW: 250,
    magnetTimerW: 260,
    magnetPickupW: 380,
    shieldPickupW: 420,
    slowMoChargeW: 40,
    slowMoPickupW: 30,
    rampBoostW: 900,
    rampApproachW: 850,
    shieldBlockW: 220,
    edgePenaltyW: 220,
  },
  scorex2: {
    comboW: 700,
    comboTimerW: 100,
    comboDropPenalty: 18000,
    nearMissW: 180,
    grazeBonusW: 500,
    distW: 1.0,
    speedW: 9.0,
    boostTimerW: 800,
    scoreBoostTimerW: 2600,
    scoreBoostPickupBase: 1600,
    shieldW: 900,
    invulnW: 300,
    magnetTimerW: 420,
    magnetPickupW: 650,
    shieldPickupW: 480,
    slowMoChargeW: 20,
    slowMoPickupW: 20,
    rampBoostW: 1100,
    rampApproachW: 950,
    shieldBlockW: 250,
    edgePenaltyW: 200,
  },
  ramphunt: {
    comboW: 650,
    comboTimerW: 90,
    comboDropPenalty: 15000,
    nearMissW: 200,
    grazeBonusW: 600,
    distW: 2.0,
    speedW: 14.0,
    boostTimerW: 1400,
    scoreBoostTimerW: 1900,
    scoreBoostPickupBase: 1200,
    shieldW: 850,
    invulnW: 250,
    magnetTimerW: 300,
    magnetPickupW: 450,
    shieldPickupW: 400,
    slowMoChargeW: 30,
    slowMoPickupW: 20,
    rampBoostW: 2200,
    rampApproachW: 1700,
    shieldBlockW: 200,
    edgePenaltyW: 180,
  },
  combo_graze: {
    comboW: 1200,
    comboTimerW: 160,
    comboDropPenalty: 25000,
    nearMissW: 360,
    grazeBonusW: 900,
    distW: 1.4,
    speedW: 10.0,
    boostTimerW: 900,
    scoreBoostTimerW: 2000,
    scoreBoostPickupBase: 1300,
    shieldW: 950,
    invulnW: 280,
    magnetTimerW: 320,
    magnetPickupW: 500,
    shieldPickupW: 500,
    slowMoChargeW: 25,
    slowMoPickupW: 20,
    rampBoostW: 1400,
    rampApproachW: 1200,
    shieldBlockW: 240,
    edgePenaltyW: 180,
  },
};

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
  const roadSegs = new Array(s.road.segments.length);
  for (let i = 0; i < roadSegs.length; i++) {
    const seg = s.road.segments[i];
    roadSegs[i] = { index: seg.index, start: seg.start, curve: seg.curve };
  }
  const tPool = new Array(s.traffic.pool.length);
  for (let i = 0; i < tPool.length; i++) {
    const o = s.traffic.pool[i];
    tPool[i] = {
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
    };
  }
  const pPool = new Array(s.powerups.pool.length);
  for (let i = 0; i < pPool.length; i++) {
    const p = s.powerups.pool[i];
    pPool[i] = { ...p };
  }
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
      segments: roadSegs,
      seed: s.road.seed,
      spawned: s.road.spawned,
      recycled: s.road.recycled,
    },
    traffic: {
      pool: tPool,
      sinceSpawn: s.traffic.sinceSpawn,
      nextId: s.traffic.nextId,
      spawned: s.traffic.spawned,
      culled: s.traffic.culled,
      nextBand: s.traffic.nextBand,
    },
    powerups: {
      pool: pPool,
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

function evalStateV2(s, shieldBlocks, rampBoosts, grazeScore, comboDrops, p, remainingTicks) {
  if (s.phase === core.Phase.Crashed) {
    return -1e9 + s.distance * 10 + s.score.score;
  }

  const ef = s.powerups.effects;
  const center = core.roadCenterAt(s.seed, s.distance);
  const relLat = s.vehicle.lateral - center;

  // Actual score + future-horizon-aware value of combo, ScoreBoost, speed, ramps, shields
  const endScale = Math.min(1, remainingTicks / 900); // taper terminal future weights near tick 3600
  let val = s.score.score;

  // Combo value is HUGE because score rate = speed * combo * x2
  val += s.score.combo * p.comboW * (0.25 + 0.75 * endScale);
  val += s.score.comboTimer * s.score.combo * p.comboTimerW * endScale;
  val -= comboDrops * p.comboDropPenalty * (0.3 + 0.7 * endScale);

  // Bonus for staying near max combo
  if (s.score.combo >= 10) {
    val += 400 * endScale;
  }
  val += s.score.nearMisses * p.nearMissW * (0.3 + 0.7 * endScale);
  val += grazeScore * p.grazeBonusW * endScale;

  // Distance & speed curve progression
  val += s.distance * p.distW;
  val += s.vehicle.speed * p.speedW * (0.2 + 0.8 * endScale);
  val += s.vehicle.boostTimer * p.boostTimerW * (0.15 + 0.85 * endScale);

  // Powerup effects (ScoreBoost 2x is massive, scaled by current combo/speed)
  const rateFactor = (s.score.combo / 10) * (0.5 + s.vehicle.speed / 240);
  const effectiveBoostSec = Math.min(ef.scoreBoostTimer, remainingTicks * DT);
  val += effectiveBoostSec * p.scoreBoostTimerW * (0.4 + 0.6 * rateFactor);
  val += ef.shield ? p.shieldW * (0.25 + 0.75 * endScale) : 0;
  val += ef.invulnTimer * p.invulnW;
  val += ef.magnetTimer * p.magnetTimerW * endScale;
  val += ef.slowMoCharges * p.slowMoChargeW * endScale;
  val += rampBoosts * p.rampBoostW;
  val += shieldBlocks * p.shieldBlockW;

  // Soft edge penalty so we don't hug walls unnecessarily
  const margin = core.ROAD.halfWidth - Math.abs(relLat);
  if (margin < 1.1) val -= (1.1 - margin) * p.edgePenaltyW;

  // Look ahead at active powerups
  const x2Missing = Math.max(0, 8 - ef.scoreBoostTimer) / 8; // 1.0 when inactive, 0.25 when 6s left
  for (let i = 0; i < s.powerups.pool.length; i++) {
    const pw = s.powerups.pool[i];
    if (!pw.active) continue;
    const ahead = pw.distance - s.distance;
    if (ahead <= 0 || ahead > 240) continue;
    const distLat = Math.abs(pw.lateral - s.vehicle.lateral);
    let w = 0;
    if (pw.kind === core.PowerupKind.ScoreBoost) {
      // Strongly attract when scoreBoostTimer is low/zero!
      w = p.scoreBoostPickupBase * (0.45 + 1.15 * x2Missing);
    } else if (pw.kind === core.PowerupKind.Shield) {
      w = ef.shield ? 40 : p.shieldPickupW;
    } else if (pw.kind === core.PowerupKind.Magnet) {
      w = ef.magnetTimer > 3 ? 80 : p.magnetPickupW;
    } else if (pw.kind === core.PowerupKind.SlowMo) {
      w = p.slowMoPickupW;
    }
    if (w > 0) {
      val += (w * Math.max(0, 1 - distLat / 16)) / (1 + ahead * 0.011);
    }
  }

  // Look ahead at traffic: attract Ramps, guide toward Gate openings, gently reward near-miss alignment when combo < 10 or comboTimer low
  const needNearMiss = s.score.combo < 10 || s.score.comboTimer < 2.2;
  for (let i = 0; i < s.traffic.pool.length; i++) {
    const o = s.traffic.pool[i];
    if (!o.active) continue;
    const ahead = o.distance - s.distance;
    if (ahead <= -1 || ahead > 220) continue;
    if (o.kind === core.ObstacleKind.Ramp) {
      if (o.consumed) continue;
      const distLat = Math.abs(o.lateral - s.vehicle.lateral);
      val += (p.rampApproachW * Math.max(0, 1 - distLat / 14)) / (1 + Math.max(0, ahead) * 0.011);
    } else if (o.kind === core.ObstacleKind.Gate) {
      const distLat = Math.abs(o.lateral - s.vehicle.lateral);
      const excess = distLat - (o.openingHalfWidth - 0.55);
      if (excess > 0 && ahead > 0) {
        val -= (excess * 45) / (1 + ahead * 0.02);
      }
    } else if (needNearMiss && ahead > 0 && ahead < 130 && !o.passed) {
      const distLat = Math.abs(o.lateral - s.vehicle.lateral);
      // Sweet spot right outside collision (2.2): 2.3 to 3.9
      if (distLat >= 2.2 && distLat <= 4.0) {
        const urgency = s.score.comboTimer < 1.5 ? 2.5 : s.score.combo < 10 ? 1.5 : 1.0;
        const closeness = 1 - Math.max(0, distLat - 2.3) / 1.7;
        val += ((120 + 180 * closeness) * urgency) / (1 + ahead * 0.02);
      }
    }
  }

  return val;
}

function lookaheadAlive(s, steps) {
  const p = cloneState(s);
  for (let m = 0; m < steps; m++) {
    const center = core.roadCenterAt(p.seed, p.distance);
    let targetLat = center;
    let nearest = null;
    let bestAhead = Infinity;
    for (let i = 0; i < p.traffic.pool.length; i++) {
      const o = p.traffic.pool[i];
      if (!o.active || o.kind === core.ObstacleKind.Ramp) continue;
      const ahead = o.distance - p.distance;
      if (ahead > -2 && ahead < 140 && ahead < bestAhead) {
        bestAhead = ahead;
        nearest = o;
      }
    }
    if (nearest) {
      if (nearest.kind === core.ObstacleKind.Gate) {
        targetLat = nearest.lateral;
      } else if (Math.abs(p.vehicle.lateral - nearest.lateral) < 3.4) {
        const leftRoom = nearest.lateral - (center - core.ROAD.halfWidth);
        const rightRoom = center + core.ROAD.halfWidth - nearest.lateral;
        targetLat =
          rightRoom >= leftRoom
            ? Math.min(center + core.ROAD.halfWidth - 1.4, nearest.lateral + 4.0)
            : Math.max(center - core.ROAD.halfWidth + 1.4, nearest.lateral - 4.0);
      }
    }
    const err = targetLat - p.vehicle.lateral;
    const steer = err < -1.0 ? -1.0 : err < -0.3 ? -0.5 : err > 1.0 ? 1.0 : err > 0.3 ? 0.5 : 0.0;
    core.update(p, { steer, deploySlowMo: false, restart: false }, DT);
    if (p.phase === core.Phase.Crashed) return false;
  }
  return true;
}

function runTasBeamV2(seed, horizon, beamWidth, chunkTicks, lookaheadTicks, profileName) {
  const profile = PROFILES[profileName] || PROFILES.balanced;
  const initState = makeFresh(seed);
  let beam = [
    {
      state: initState,
      actions: [],
      shieldBlocks: 0,
      rampBoosts: 0,
      grazeScore: 0,
      comboDrops: 0,
      val: evalStateV2(initState, 0, 0, 0, 0, profile, horizon),
    },
  ];

  let t = 0;
  while (t < horizon) {
    const stepLen = Math.min(chunkTicks, horizon - t);
    const remainingAfter = horizon - (t + stepLen);
    const nextBeam = [];

    for (let bi = 0; bi < beam.length; bi++) {
      const node = beam[bi];
      if (node.state.phase !== core.Phase.Playing) continue;

      for (let ai = 0; ai < ACTION_TOKENS.length; ai++) {
        const tok = ACTION_TOKENS[ai];
        const steer = STEER_MAP[tok];
        const s = cloneState(node.state);
        let sb = node.shieldBlocks;
        let rb = node.rampBoosts;
        let gs = node.grazeScore;
        let cd = node.comboDrops;
        let prevCombo = s.score.combo;
        let crashed = false;
        const chunkActs = new Array(stepLen);
        let actualLen = 0;

        for (let k = 0; k < stepLen; k++) {
          if (s.phase !== core.Phase.Playing) {
            crashed = true;
            break;
          }
          chunkActs[k] = tok;
          actualLen++;
          core.update(s, { steer, deploySlowMo: false, restart: false }, DT);
          if (s.lastEvents.shieldBlocked) sb++;
          if (s.lastEvents.rampBoosts) rb += s.lastEvents.rampBoosts;
          if (s.lastEvents.nearMisses > 0) {
            const closest = s.lastEvents.nearMissClosest;
            if (closest && closest < 4.0) {
              gs += Math.max(0, (4.0 - closest) / 1.7);
            }
          }
          if (s.score.combo < prevCombo) {
            cd++;
          }
          prevCombo = s.score.combo;
        }

        if (crashed || s.phase === core.Phase.Crashed) {
          continue; // Never keep crashed branches when alive branches exist
        }

        let peekPenalty = 0;
        if (lookaheadTicks > 0 && remainingAfter > 0) {
          if (!lookaheadAlive(s, Math.min(lookaheadTicks, remainingAfter))) {
            peekPenalty = 6000;
          }
        }

        const val = evalStateV2(s, sb, rb, gs, cd, profile, remainingAfter) - peekPenalty;
        nextBeam.push({
          state: s,
          actions: actualLen === stepLen ? node.actions.concat(chunkActs) : node.actions.concat(chunkActs.slice(0, actualLen)),
          shieldBlocks: sb,
          rampBoosts: rb,
          grazeScore: gs,
          comboDrops: cd,
          val,
        });
      }
    }

    if (nextBeam.length === 0) break;

    nextBeam.sort((a, b) => b.val - a.val);

    // Diversity selection with guaranteed elite slots + bucket caps
    const selected = [];
    const seen = new Set();
    const eliteRaw = Math.min(Math.max(8, Math.floor(beamWidth * 0.15)), nextBeam.length);

    // 1. Top raw heuristic value
    for (let i = 0; i < eliteRaw; i++) {
      selected.push(nextBeam[i]);
      seen.add(nextBeam[i]);
    }

    // 2. Diversity buckets: (latBin, comboBin, x2Active, boostActive, shield)
    const buckets = new Map();
    const maxPerBucket = Math.max(2, Math.floor(beamWidth / 20));
    for (let i = 0; i < nextBeam.length && selected.length < beamWidth; i++) {
      const cand = nextBeam[i];
      if (seen.has(cand)) continue;
      const latBin = Math.round(cand.state.vehicle.lateral / 1.2);
      const comboBin = cand.state.score.combo >= 10 ? 2 : cand.state.score.combo >= 5 ? 1 : 0;
      const x2Bin = cand.state.powerups.effects.scoreBoostTimer > 0.5 ? 1 : 0;
      const boostBin = cand.state.vehicle.boostTimer > 0 ? 1 : 0;
      const shBin = cand.state.powerups.effects.shield ? 1 : 0;
      const key = `${latBin}:${comboBin}:${x2Bin}:${boostBin}:${shBin}`;
      const cnt = buckets.get(key) ?? 0;
      if (cnt < maxPerBucket) {
        selected.push(cand);
        seen.add(cand);
        buckets.set(key, cnt + 1);
      }
    }

    // 3. Fill remaining slots with best remaining
    for (let i = 0; i < nextBeam.length && selected.length < beamWidth; i++) {
      if (!seen.has(nextBeam[i])) {
        selected.push(nextBeam[i]);
        seen.add(nextBeam[i]);
      }
    }

    beam = selected;
    t += stepLen;
  }

  const alive = beam.filter((n) => n.state.phase === core.Phase.Playing && n.actions.length === horizon);
  const pool = alive.length > 0 ? alive : beam;
  pool.sort((a, b) => b.state.score.score - a.state.score.score);
  return pool[0] ? pool[0].actions : [];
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
    seed: 42,
    horizon: 3600,
    beam: 256,
    chunk: 4,
    lookahead: 18,
    profile: "balanced",
    out: null,
    agentId: null,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--seed") args.seed = Number(argv[++i]);
    else if (a === "--horizon") args.horizon = Number(argv[++i]);
    else if (a === "--beam") args.beam = Number(argv[++i]);
    else if (a === "--chunk") args.chunk = Number(argv[++i]);
    else if (a === "--lookahead") args.lookahead = Number(argv[++i]);
    else if (a === "--profile") args.profile = argv[++i];
    else if (a === "--out") args.out = argv[++i];
    else if (a === "--agent") args.agentId = argv[++i];
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv);
  const t0 = Date.now();
  const actions = runTasBeamV2(args.seed, args.horizon, args.beam, args.chunk, args.lookahead, args.profile);
  const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(3));
  const agentId = args.agentId || `tas_v2_${args.profile}_w${args.beam}_c${args.chunk}`;
  const notes = `v2 rolling-horizon beam search (profile=${args.profile}, w=${args.beam}, chunk=${args.chunk}t, lookahead=${args.lookahead}t) optimizing ramp chaining, ScoreBoost 2x uptime, shields, 10x combo maintenance, and close graze bonuses.`;

  const sub = buildSubmission({
    seed: args.seed,
    horizon: args.horizon,
    agentId,
    actions,
    notes,
    extra: {
      solver_version: "v2",
      profile: args.profile,
      beam_width: args.beam,
      chunk_ticks: args.chunk,
      lookahead_ticks: args.lookahead,
      search_elapsed_sec: elapsedSec,
    },
  });

  if (args.out) {
    fs.mkdirSync(path.dirname(args.out), { recursive: true });
    fs.writeFileSync(args.out, JSON.stringify(sub, null, 2) + "\n");
  }

  console.log(
    JSON.stringify({
      seed: sub.rng_seed,
      agent_id: sub.agent_id,
      profile: args.profile,
      beam: args.beam,
      chunk: args.chunk,
      lookahead: args.lookahead,
      phase: sub.extra.phase,
      ticks: sub.frames_or_moves,
      crashes: sub.extra.crashes,
      score: sub.final_score,
      distance: sub.extra.distance,
      peak_combo: sub.extra.peak_combo,
      near_misses: sub.extra.near_misses,
      powerups_collected: sub.extra.powerups_collected,
      shields_collected: sub.extra.shields_collected,
      shield_blocks: sub.extra.shield_blocks,
      ramp_boosts: sub.extra.ramp_boosts,
      verified_double_run: sub.verified_double_run,
      determinism_hash: sub.determinism_hash,
      actions_sha256: sub.extra.actions_sha256,
      search_elapsed_sec: elapsedSec,
      out: args.out,
    }),
  );
}

main();
