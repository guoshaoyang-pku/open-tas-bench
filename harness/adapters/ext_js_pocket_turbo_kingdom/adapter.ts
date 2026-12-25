import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import RAPIER from "@dimforge/rapier3d-compat";
import { FixedStep } from "/tmp/open-tas-ext-batch33/zhangxiaohe-2016__pocket-turbo-kingdom/src/core/FixedStep.ts";
import { Track } from "/tmp/open-tas-ext-batch33/zhangxiaohe-2016__pocket-turbo-kingdom/src/track/Track.ts";
import { KartPhysics } from "/tmp/open-tas-ext-batch33/zhangxiaohe-2016__pocket-turbo-kingdom/src/vehicle/KartPhysics.ts";
import { KARTS, LAPS, CHECKPOINTS } from "/tmp/open-tas-ext-batch33/zhangxiaohe-2016__pocket-turbo-kingdom/src/config/game.ts";
import { AIDriver } from "/tmp/open-tas-ext-batch33/zhangxiaohe-2016__pocket-turbo-kingdom/src/ai/AIDriver.ts";
import { RaceManager } from "/tmp/open-tas-ext-batch33/zhangxiaohe-2016__pocket-turbo-kingdom/src/race/RaceManager.ts";
import { emptyControls, type Controls } from "/tmp/open-tas-ext-batch33/zhangxiaohe-2016__pocket-turbo-kingdom/src/input/InputManager.ts";

const REPO_URL = "https://github.com/zhangxiaohe-2016/pocket-turbo-kingdom";
const COMMIT_SHA = "f1dadd1434cf";
const TICK_RATE_HZ = 60;
const DT = 1 / TICK_RATE_HZ;
const SETTLE_TICKS = 80;
const MAX_RACE_TICKS = 12000; // 200 seconds cap

export interface SolverConfig {
  lookaheadBase: number;
  lookaheadSpeed: number;
  steerGain: number;
  useShortcut: boolean;
  shortcutPreLead: number;
  shortcutTargetLane: number;
  useBoostPads: boolean;
  useRampTrick: boolean;
  useFlatHopTrick: boolean;
  hopMinSpeed: number;
  hopMaxCurvature: number;
  driftCurvature: number;
  driftMinError: number;
  driftMinSpeed: number;
  driftReleaseLevel: number;
  obstacleMargin: number;
  cornerSlowFactor: number;
  targetSpeedMult: number;
  apexBias: number;
}

export const DEFAULT_TAS_CONFIG: SolverConfig = {
  lookaheadBase: 8.5,
  lookaheadSpeed: 0.34,
  steerGain: 2.35,
  useShortcut: true,
  shortcutPreLead: 0.032,
  shortcutTargetLane: 0.0,
  useBoostPads: true,
  useRampTrick: true,
  useFlatHopTrick: false,
  hopMinSpeed: 22,
  hopMaxCurvature: 0.14,
  driftCurvature: 0.22,
  driftMinError: 0.18,
  driftMinSpeed: 15,
  driftReleaseLevel: 2,
  obstacleMargin: 4.5,
  cornerSlowFactor: 7.0,
  targetSpeedMult: 1.0,
  apexBias: 2.4,
};

function round2(n: number): number {
  const r = Math.round(n * 100) / 100;
  return r === 0 ? 0 : r;
}

function encodeAction(c: Controls): string {
  const th = c.throttle > 0.5 ? 1 : 0;
  const br = c.brake > 0.2 ? 1 : 0;
  const st = round2(Math.max(-1, Math.min(1, c.steer)));
  const dr = c.drift ? 1 : 0;
  const jp = c.jump ? 1 : 0;
  return `${th},${br},${st.toFixed(2)},${dr},${jp}`;
}

function decodeAction(s: string): Controls {
  const [th, br, st, dr, jp] = s.split(",");
  const c = emptyControls();
  c.throttle = Number(th);
  c.brake = Number(br);
  c.steer = Number(st);
  c.drift = dr === "1";
  c.jump = jp === "1";
  return c;
}

function sha256Hex(payload: string): string {
  return "sha256:" + crypto.createHash("sha256").update(payload).digest("hex");
}

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function canonicalStateHash(k: KartPhysics, race: RaceManager, frames: number, resets: number, maxAir: number, boostCount: number, trickCount: number): string {
  const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
  const summary = {
    finished: k.finished,
    finishTime: r6(k.finishTime),
    lap: k.lap,
    lapTimes: k.lapTimes.map(r6),
    lastCheckpoint: k.lastCheckpoint,
    progress: r6(k.progress),
    pos: [r6(k.position.x), r6(k.position.y), r6(k.position.z)],
    yaw: r6(k.yaw),
    speed: r6(k.speed),
    frames,
    resets,
    elapsed: r6(race.elapsed),
    maxAir: r6(maxAir),
    boostCount,
    trickCount,
  };
  return sha256Hex(JSON.stringify(summary));
}

class TASDriver {
  private lastT = 0;
  private shortcutActive = false;
  constructor(private kart: KartPhysics, private cfg: SolverConfig) {}

  update(trackTime: number): Controls {
    const k = this.kart;
    const tr = k.track;
    const p = k.projection;
    const c = emptyControls();
    if (k.finished) return c;

    const u = p.t;
    const len = tr.length;
    const cfg = this.cfg;

    // Curvature sampling ahead
    const nowTan = p.sample.tangent;
    const tan18 = tr.at(u + 18 / len).tangent;
    const tan34 = tr.at(u + 34 / len).tangent;
    const cross18 = nowTan.x * tan18.z - nowTan.z * tan18.x;
    const curvature18 = Math.acos(Math.max(-1, Math.min(1, nowTan.dot(tan18))));
    const curvature34 = Math.acos(Math.max(-1, Math.min(1, nowTan.dot(tan34))));
    const curvature = Math.max(curvature18, curvature34 * 0.85);

    // Target point selection
    let targetX = 0;
    let targetZ = 0;
    let onShortcutApproach = false;
    let insideShortcut = false;

    const sc = tr.shortcut;
    if (cfg.useShortcut && sc) {
      const distToEntry = ((sc.start - u + 1) % 1);
      if (u >= sc.start - cfg.shortcutPreLead && u <= sc.end - 0.008) {
        onShortcutApproach = true;
        // Compute point along the chord a -> b
        const dx = sc.b.x - sc.a.x;
        const dz = sc.b.z - sc.a.z;
        const chordLen = Math.hypot(dx, dz);
        let f = ((k.position.x - sc.a.x) * dx + (k.position.z - sc.a.z) * dz) / (dx * dx + dz * dz);
        f = Math.max(0, Math.min(1, f));
        if (f > 0.01 && f < 0.99 && Math.hypot(k.position.x - (sc.a.x + dx * f), k.position.z - (sc.a.z + dz * f)) < 3.6) {
          insideShortcut = true;
        }
        const lookDist = Math.max(7, cfg.lookaheadBase + Math.abs(k.speed) * cfg.lookaheadSpeed * 0.85);
        const fTarget = Math.min(1.04, Math.max(0, f) + lookDist / chordLen);
        if (u < sc.start + 0.002 && !insideShortcut) {
          // Aim right at the entry of the chord
          const entryBlend = Math.max(0, Math.min(1, 1 - distToEntry / cfg.shortcutPreLead));
          targetX = sc.a.x + dx * (0.08 * entryBlend);
          targetZ = sc.a.z + dz * (0.08 * entryBlend);
        } else if (fTarget <= 1.0) {
          targetX = sc.a.x + dx * fTarget;
          targetZ = sc.a.z + dz * fTarget;
        } else {
          // Blend cleanly back onto main track past sc.end
          const over = (fTarget - 1.0) * chordLen;
          const pt = tr.point(sc.end + over / len, 0);
          targetX = pt.x;
          targetZ = pt.z;
        }
      }
    }

    if (!onShortcutApproach) {
      const look = cfg.lookaheadBase + Math.abs(k.speed) * cfg.lookaheadSpeed;
      // Default racing line: apex hugging based on signed curvature
      let lane = 0;
      const apexSign = cross18 >= 0 ? -1 : 1; // right-hand vs left-hand curve
      if (curvature18 > 0.09) {
        lane = apexSign * Math.min(4.8, curvature18 * cfg.apexBias * 5.0);
      }

      // Boost pad alignment overrides apex bias near boost pads
      if (cfg.useBoostPads) {
        for (const bt of tr.boostTs) {
          let ahead = bt - u;
          if (ahead < -0.5) ahead += 1;
          const aheadMeters = ahead * len;
          if (aheadMeters > -1.5 && aheadMeters < 24) {
            lane = 0;
            break;
          }
        }
      }

      // Obstacle avoidance (moving kinematic balls)
      for (const obstacle of tr.obstacles) {
        let ahead = obstacle.t - u;
        if (ahead < 0) ahead += 1;
        const aheadMeters = ahead * len;
        if (aheadMeters < 32 && aheadMeters > -2) {
          const pos = obstacle.body.translation();
          const s = tr.at(obstacle.t);
          const obsSide = (pos.x - s.p.x) * s.right.x + (pos.z - s.p.z) * s.right.z;
          // Predict slightly ahead based on obstacle motion
          const tArrive = Math.max(0, aheadMeters / Math.max(12, Math.abs(k.speed)));
          const obsPred = Math.sin((trackTime + tArrive) * 1.05 + obstacle.phase) * 6;
          const worstSide = Math.abs(obsPred) < 2.2 ? obsPred : (obsSide + obsPred) * 0.5;
          lane = worstSide >= 0 ? -cfg.obstacleMargin : cfg.obstacleMargin;
        }
      }

      // Clamp lane safely inside road
      lane = Math.max(-5.8, Math.min(5.8, lane));
      const pt = tr.point(u + look / len, lane);
      targetX = pt.x;
      targetZ = pt.z;
    }

    const angle = Math.atan2(targetX - k.position.x, targetZ - k.position.z);
    const error = wrapAngle(angle - k.yaw);

    // Steering
    c.steer = Math.max(-1, Math.min(1, -error * cfg.steerGain));

    // Speed control (full throttle almost everywhere; minimal brake only if extreme error)
    const maxSpd = k.spec.speed * (k.boost > 0 ? 1.4 : 1) * cfg.targetSpeedMult;
    const cornerCap = Math.max(15, maxSpd - curvature18 * cfg.cornerSlowFactor);
    c.throttle = (onShortcutApproach && Math.abs(error) > 0.55) ? 0.55 : (k.speed <= cornerCap + 1.0 ? 1 : 0.65);
    c.brake = (!insideShortcut && Math.abs(error) > 1.05 && k.speed > 18) ? 0.35 : 0;

    // Drift / mini-turbo logic (avoid drifting on the narrow 2.5m shortcut!)
    if (!onShortcutApproach && k.speed > cfg.driftMinSpeed && k.stun <= 0) {
      const wantStartDrift = curvature > cfg.driftCurvature && Math.abs(error) > cfg.driftMinError && Math.abs(c.steer) > 0.25 && k.grounded;
      const keepDrift = k.drift && (
        (k.driftLevel < cfg.driftReleaseLevel && (curvature > cfg.driftCurvature * 0.55 || Math.abs(error) > 0.14)) ||
        (k.driftLevel >= cfg.driftReleaseLevel && curvature > cfg.driftCurvature * 0.85 && Math.abs(error) > 0.22)
      );
      c.drift = k.drift ? keepDrift : wantStartDrift;
      // If releasing drift on exit, briefly straighten is automatic from error
    } else if (k.drift && k.driftLevel > 0) {
      // Release charged mini-turbo immediately entering shortcut or straight!
      c.drift = false;
    }

    // Ramp jump + air trick for free +0.8s boost
    if (cfg.useRampTrick && !onShortcutApproach) {
      if (u > 0.136 && u < 0.148 && k.grounded && k.jumpCooldown === 0 && Math.abs(error) < 0.25) {
        c.jump = true;
      } else if (!k.grounded && k.airTime > 0.12 && !k.trick && k.jumpCooldown === 0) {
        c.jump = true;
      }
    }

    // Optional flat-ground hop-trick on long straights
    if (cfg.useFlatHopTrick && !onShortcutApproach && !k.drift) {
      const nearPad = tr.boostTs.some(bt => {
        let a = bt - u; if (a < -0.5) a += 1;
        return a * len > -2 && a * len < 14;
      });
      const nearShortcut = sc ? (Math.abs(u - sc.start) < 0.045 || Math.abs(u - sc.end) < 0.03) : false;
      const nearRamp = u > 0.11 && u < 0.18;
      if (!nearPad && !nearShortcut && !nearRamp && curvature < cfg.hopMaxCurvature && Math.abs(error) < 0.12 && p.distance < 4.5 && k.speed > cfg.hopMinSpeed) {
        if (k.grounded && k.jumpCooldown === 0 && k.boost < 0.25) {
          c.jump = true;
        } else if (!k.grounded && k.airTime > 0.12 && !k.trick && k.jumpCooldown === 0) {
          c.jump = true;
        }
      }
    }

    this.lastT = u;
    return c;
  }
}

interface SimResult {
  kartId: string;
  mode: string;
  agentId: string;
  seed: number;
  finished: boolean;
  finishTime: number;
  lap: number;
  lapTimes: number[];
  frames: number;
  countdownTicks: number;
  resets: number;
  maxAir: number;
  boostCount: number;
  trickCount: number;
  releasedBoostCount: number;
  boostPadCount: number;
  shortcutTicks: number;
  offroadTicks: number;
  trackLength: number;
  actions: string[];
  determinismHash: string;
  actionsSha256: string;
}

function runSimulation(
  kartId: string,
  driverMode: "baseline" | "tas" | "replay",
  seed: number,
  cfg: SolverConfig,
  replayActions?: string[],
  recordActions = true
): SimResult {
  const spec = KARTS.find((x) => x.id === kartId);
  if (!spec) throw new Error(`Unknown kart id: ${kartId}`);

  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = DT;
  const track = new Track(world, undefined, false);
  const kart = new KartPhysics(0, spec, world, track);
  const race = new RaceManager([kart], "time");
  const fixedStep = new FixedStep();

  // Standard 80-tick suspension settle (matches upstream tests/physics.test.ts)
  const empty = emptyControls();
  for (let i = 0; i < SETTLE_TICKS; i++) {
    track.update(DT, 0);
    kart.preStep(DT, empty, false);
    world.step();
    kart.postStep(DT);
  }

  race.start();
  let countdownTicks = 0;
  let globalTick = 0;
  while (race.state === "countdown" && countdownTicks < 400) {
    fixedStep.advance(DT, (stepDt) => {
      track.update(stepDt, globalTick * stepDt);
      kart.preStep(stepDt, empty, false);
      world.step();
      kart.postStep(stepDt);
      race.step(stepDt);
      globalTick++;
    });
    countdownTicks++;
  }

  const ai = driverMode === "baseline" ? new AIDriver(kart, 0) : null;
  const tas = driverMode === "tas" ? new TASDriver(kart, cfg) : null;

  const actions: string[] = [];
  let resets = 0;
  let frames = 0;
  let maxAir = 0;
  let boostCount = 0;
  let trickCount = 0;
  let releasedBoostCount = 0;
  let boostPadCount = 0;
  let shortcutTicks = 0;
  let offroadTicks = 0;
  let prevBoost = kart.boost;
  let prevBoostPadCd = kart.boostPadCooldown;
  let prevTrick = kart.trick;

  const maxTicks = replayActions ? replayActions.length : MAX_RACE_TICKS;

  for (let i = 0; i < maxTicks; i++) {
    const trackTime = globalTick * DT;
    let ctrl: Controls;
    if (driverMode === "replay") {
      ctrl = decodeAction(replayActions![i]);
    } else if (driverMode === "baseline") {
      ctrl = ai!.update(DT, kart.progress);
      // Quantize actions identically so recorded replay matches live execution bit-for-bit!
      ctrl = decodeAction(encodeAction(ctrl));
    } else {
      ctrl = tas!.update(trackTime);
      ctrl = decodeAction(encodeAction(ctrl));
    }

    if (recordActions) {
      actions.push(encodeAction(ctrl));
    }

    fixedStep.advance(DT, (stepDt) => {
      track.update(stepDt, globalTick * stepDt);
      if (kart.needsReset) {
        kart.reset();
        resets++;
      }
      kart.preStep(stepDt, kart.finished ? empty : ctrl, !kart.finished);
      world.step();
      kart.postStep(stepDt);
      race.step(stepDt);
      globalTick++;
    });

    frames++;
    if (!kart.grounded) maxAir = Math.max(maxAir, kart.airTime);
    if (kart.releasedBoost > 0) releasedBoostCount++;
    if (kart.boostPadCooldown > prevBoostPadCd + 0.5) boostPadCount++;
    if (kart.trick && !prevTrick) trickCount++;
    if (kart.boost > prevBoost + 0.05) boostCount++;
    if (kart.projection.shortcut) shortcutTicks++;
    const offLimit = kart.projection.shortcut ? 2.5 : track.halfWidth;
    if (kart.projection.distance > offLimit) offroadTicks++;

    prevBoost = kart.boost;
    prevBoostPadCd = kart.boostPadCooldown;
    prevTrick = kart.trick;

    if (kart.finished) break;
  }

  const actionsSha256 = sha256Hex(JSON.stringify(actions));
  const determinismHash = canonicalStateHash(kart, race, frames, resets, maxAir, boostCount, trickCount);
  const trackLength = track.length;
  world.free();

  return {
    kartId,
    mode: driverMode,
    agentId: driverMode === "baseline" ? "baseline_ai" : "tas_lookahead_boost",
    seed,
    finished: kart.finished,
    finishTime: Math.round(kart.finishTime * 1e6) / 1e6,
    lap: kart.lap,
    lapTimes: kart.lapTimes.map((t) => Math.round(t * 1e6) / 1e6),
    frames,
    countdownTicks,
    resets,
    maxAir: Math.round(maxAir * 1e4) / 1e4,
    boostCount,
    trickCount,
    releasedBoostCount,
    boostPadCount,
    shortcutTicks,
    offroadTicks,
    trackLength: Math.round(trackLength * 1e3) / 1e3,
    actions,
    determinismHash,
    actionsSha256,
  };
}

function buildReplayJson(res: SimResult, levelId: string, notes: string, extraCfg?: Partial<SolverConfig>) {
  return {
    schema_version: "1.0",
    game_id: "ext_js_pocket_turbo_kingdom",
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: res.seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: res.actions,
    final_score: res.finishTime,
    frames_or_moves: res.frames,
    metric_label: "seconds",
    higher_is_better: false,
    determinism_hash: res.determinismHash,
    actions_sha256: res.actionsSha256,
    agent_id: res.agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      repo_url: REPO_URL,
      commit_sha_full: COMMIT_SHA,
      track_name: "发条蘑菇山谷",
      track_length_m: res.trackLength,
      kart_id: res.kartId,
      mode: "time",
      laps_target: LAPS,
      checkpoints_per_lap: CHECKPOINTS,
      finished: res.finished,
      lap_completed: res.lap,
      lap_times_sec: res.lapTimes,
      settle_ticks: SETTLE_TICKS,
      countdown_ticks: res.countdownTicks,
      resets: res.resets,
      crashes: res.resets,
      max_air_sec: res.maxAir,
      boost_events: res.boostCount,
      mini_turbo_releases: res.releasedBoostCount,
      boost_pad_hits: res.boostPadCount,
      air_tricks: res.trickCount,
      shortcut_ticks: res.shortcutTicks,
      offroad_ticks: res.offroadTicks,
      action_encoding: "throttle(0|1),brake(0|1),steer(-1.00..1.00),drift(0|1),jump(0|1)",
      ...(extraCfg ? { solver_config: extraCfg } : {}),
    },
  };
}

function parseArgs(argv: string[]) {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) {
      const k = argv[i].slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true";
      args[k] = v;
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  await RAPIER.init();

  const mode = args.mode || "baseline";
  const kartId = args.kart || "pip";
  const seed = Number(args.seed || "42");

  if (mode === "verify") {
    const replayPath = args.replay;
    if (!replayPath) throw new Error("--replay required for verify mode");
    const data = JSON.parse(fs.readFileSync(replayPath, "utf8"));
    const kId = data.extra?.kart_id || kartId;
    const rSeed = Number(data.rng_seed ?? 42);
    const re = runSimulation(kId, "replay", rSeed, DEFAULT_TAS_CONFIG, data.actions, true);
    const ok =
      re.finished === true &&
      re.resets === (data.extra?.resets ?? 0) &&
      re.finishTime === data.final_score &&
      re.frames === data.frames_or_moves &&
      re.determinismHash === data.determinism_hash &&
      re.actionsSha256 === data.actions_sha256;
    console.log(JSON.stringify({
      file: path.basename(replayPath),
      ok,
      finished: re.finished,
      final_score: re.finishTime,
      expected_score: data.final_score,
      frames: re.frames,
      resets: re.resets,
      determinism_hash_match: re.determinismHash === data.determinism_hash,
      actions_sha256_match: re.actionsSha256 === data.actions_sha256,
      determinism_hash: re.determinismHash,
      actions_sha256: re.actionsSha256,
    }, null, 2));
    process.exit(ok ? 0 : 1);
  }

  if (mode === "optimize") {
    const candidates: SolverConfig[] = [];
    for (const driftCurv of [0.16, 0.22, 0.28]) {
      for (const driftRel of [1, 2, 3]) {
        for (const flatHop of [false, true]) {
          for (const cornerSlow of [0, 4, 8]) {
            candidates.push({
              ...DEFAULT_TAS_CONFIG,
              driftCurvature: driftCurv,
              driftReleaseLevel: driftRel,
              useFlatHopTrick: flatHop,
              cornerSlowFactor: cornerSlow,
            });
          }
        }
      }
    }
    let best: { cfg: SolverConfig; res: SimResult } | null = null;
    for (const c of candidates) {
      const res = runSimulation(kartId, "tas", seed, c, undefined, false);
      if (res.finished && res.resets === 0) {
        if (!best || res.finishTime < best.res.finishTime) {
          best = { cfg: c, res };
        }
      }
    }
    if (!best) {
      console.error("NO 0-reset candidate found in initial sweep!");
      process.exit(1);
    }
    // Phase 2: coordinate refinement around best
    const refineKeys: Array<{ key: keyof SolverConfig; vals: number[] }> = [
      { key: "lookaheadBase", vals: [6.5, 7.5, 8.5, 10.0, 11.5] },
      { key: "lookaheadSpeed", vals: [0.24, 0.30, 0.36, 0.42] },
      { key: "steerGain", vals: [1.8, 2.1, 2.4, 2.8, 3.2] },
      { key: "shortcutPreLead", vals: [0.022, 0.030, 0.038, 0.048] },
      { key: "apexBias", vals: [1.2, 2.0, 2.8, 3.6] },
      { key: "driftMinError", vals: [0.12, 0.18, 0.25, 0.32] },
      { key: "hopMinSpeed", vals: [16, 20, 24, 28] },
      { key: "hopMaxCurvature", vals: [0.10, 0.15, 0.22, 0.30] },
    ];
    for (const rk of refineKeys) {
      for (const v of rk.vals) {
        const trial = { ...best.cfg, [rk.key]: v };
        const res = runSimulation(kartId, "tas", seed, trial, undefined, false);
        if (res.finished && res.resets === 0 && res.finishTime < best.res.finishTime) {
          best = { cfg: trial, res };
        }
      }
    }
    console.log(JSON.stringify({
      kartId,
      best_time: best.res.finishTime,
      frames: best.res.frames,
      lapTimes: best.res.lapTimes,
      resets: best.res.resets,
      boostCount: best.res.boostCount,
      releasedBoostCount: best.res.releasedBoostCount,
      boostPadCount: best.res.boostPadCount,
      trickCount: best.res.trickCount,
      shortcutTicks: best.res.shortcutTicks,
      offroadTicks: best.res.offroadTicks,
      cfg: best.cfg,
    }, null, 2));
    return;
  }

  // baseline or tas
  const cfg = args.config ? { ...DEFAULT_TAS_CONFIG, ...JSON.parse(args.config) } : DEFAULT_TAS_CONFIG;
  const res = runSimulation(kartId, mode as "baseline" | "tas", seed, cfg, undefined, true);
  // Mandatory double-run replay verification from recorded actions alone!
  const verify = runSimulation(kartId, "replay", seed, cfg, res.actions, true);
  if (
    verify.finished !== res.finished ||
    verify.finishTime !== res.finishTime ||
    verify.frames !== res.frames ||
    verify.determinismHash !== res.determinismHash ||
    verify.actionsSha256 !== res.actionsSha256
  ) {
    throw new Error(`DOUBLE-RUN MISMATCH for ${kartId} ${mode}!`);
  }

  const levelId = `valley_time_${kartId}_3lap`;
  const notes = mode === "baseline"
    ? `Upstream AIDriver(kart,0) baseline on zhangxiaohe-2016/pocket-turbo-kingdom (${COMMIT_SHA}) headless Rapier3D FixedStep (60 Hz), 3-lap time trial (${kartId}).`
    : `TAS lookahead+shortcut+boost+drift+trick solver on zhangxiaohe-2016/pocket-turbo-kingdom (${COMMIT_SHA}) headless Rapier3D FixedStep (60 Hz), 3-lap time trial (${kartId}); double-run verified.`;

  const json = buildReplayJson(res, levelId, notes, mode === "tas" ? cfg : undefined);
  if (args.out) {
    fs.mkdirSync(path.dirname(args.out), { recursive: true });
    fs.writeFileSync(args.out, JSON.stringify(json, null, 2) + "\n", "utf8");
  }
  console.log(JSON.stringify({
    level_id: levelId,
    agent_id: res.agentId,
    finished: res.finished,
    final_score: res.finishTime,
    frames: res.frames,
    lapTimes: res.lapTimes,
    resets: res.resets,
    boostCount: res.boostCount,
    releasedBoostCount: res.releasedBoostCount,
    boostPadCount: res.boostPadCount,
    trickCount: res.trickCount,
    shortcutTicks: res.shortcutTicks,
    offroadTicks: res.offroadTicks,
    determinism_hash: res.determinismHash,
    actions_sha256: res.actionsSha256,
    verified_double_run: true,
    out: args.out || null,
  }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
