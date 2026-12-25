import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import RAPIER from "@dimforge/rapier3d-compat";
import { FixedStep } from "/tmp/open-tas-ext-batch33/zhangxiaohe-2016__pocket-turbo-kingdom/src/core/FixedStep.ts";
import { Track } from "/tmp/open-tas-ext-batch33/zhangxiaohe-2016__pocket-turbo-kingdom/src/track/Track.ts";
import { KartPhysics } from "/tmp/open-tas-ext-batch33/zhangxiaohe-2016__pocket-turbo-kingdom/src/vehicle/KartPhysics.ts";
import { KARTS, LAPS, CHECKPOINTS } from "/tmp/open-tas-ext-batch33/zhangxiaohe-2016__pocket-turbo-kingdom/src/config/game.ts";
import { RaceManager } from "/tmp/open-tas-ext-batch33/zhangxiaohe-2016__pocket-turbo-kingdom/src/race/RaceManager.ts";
import { emptyControls, type Controls } from "/tmp/open-tas-ext-batch33/zhangxiaohe-2016__pocket-turbo-kingdom/src/input/InputManager.ts";

const REPO_URL = "https://github.com/zhangxiaohe-2016/pocket-turbo-kingdom";
const COMMIT_SHA = "f1dadd1434cf";
const TICK_RATE_HZ = 60;
const DT = 1 / TICK_RATE_HZ;
const SETTLE_TICKS = 80;
const MAX_RACE_TICKS = 12000;
const NSEC = 16;

export interface V4Config {
  lookaheadBase: number;
  lookaheadSpeed: number;
  steerGain: number;
  slipBlend: number;
  maxLane: number;
  apexGain: number;
  apexLook1: number;
  apexLook2: number;
  useShortcut: boolean;
  shortcutPreLead: number;
  shortcutEntryBias: number;
  shortcutExitLead: number;
  shortcutSteerGain: number;
  shortcutLookahead: number;
  shortcutTargetLane: number;
  shortcutEntryLane: number;
  shortcutExitLane: number;
  useDriftBoost: boolean;
  driftInShortcut: boolean;
  driftInPreShortcut: boolean;
  driftTargetLevel: number;
  driftReleaseBoost: number;
  driftEmergencyMargin: number;
  driftShortcutLimit: number;
  pwmDeadband: number;
  pwmGain: number;
  useBoostPads: boolean;
  boostPadRange: number;
  boostPadMaxLane: number;
  useRampJump: boolean;
  rampJumpMinU: number;
  rampJumpMaxU: number;
  useAirTrick: boolean;
  obstacleMargin: number;
  obstacleLookDist: number;
  brakeErrorMin: number;
  sectorCount: number;
  sectorLanes: number[];
  secLaneOff: number[];
  secLookOff: number[];
  secNoDrift: number[];
  secGainMult: number[];
  secMaxLane: number[];
  // NEW v4 per-sector drift & boost controls
  secDriftRelOff: number[];
  secDriftLvl: number[];
  // Extra optional ramp jump window
  useRampJump2?: boolean;
  rampJump2MinU?: number;
  rampJump2MaxU?: number;
  // Early lap 1 launch jump trick
  lap1TrickAtTick?: number;
}

function zArr(n: number, v = 0) { return Array(n).fill(v); }
function round2(n: number): number { const r = Math.round(n * 100) / 100; return r === 0 ? 0 : r; }
function clamp(v: number, lo: number, hi: number): number { return Math.max(lo, Math.min(hi, v)); }
function encodeAction(c: Controls): string {
  const th = c.throttle > 0.5 ? 1 : 0;
  const br = c.brake > 0.2 ? 1 : 0;
  const st = round2(clamp(c.steer, -1, 1));
  return `${th},${br},${st.toFixed(2)},${c.drift ? 1 : 0},${c.jump ? 1 : 0}`;
}
function decodeAction(s: string): Controls {
  const [th, br, st, dr, jp] = s.split(",");
  const c = emptyControls();
  c.throttle = Number(th); c.brake = Number(br); c.steer = Number(st); c.drift = dr === "1"; c.jump = jp === "1";
  return c;
}
function sha256Hex(payload: string): string { return "sha256:" + crypto.createHash("sha256").update(payload).digest("hex"); }
function wrapAngle(a: number): number { return Math.atan2(Math.sin(a), Math.cos(a)); }
function canonicalStateHash(k: KartPhysics, race: RaceManager, frames: number, resets: number, maxAir: number, boostCount: number, trickCount: number): string {
  const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
  return sha256Hex(JSON.stringify({
    finished: k.finished, finishTime: r6(k.finishTime), lap: k.lap, lapTimes: k.lapTimes.map(r6),
    lastCheckpoint: k.lastCheckpoint, progress: r6(k.progress),
    pos: [r6(k.position.x), r6(k.position.y), r6(k.position.z)], yaw: r6(k.yaw), speed: r6(k.speed),
    frames, resets, elapsed: r6(race.elapsed), maxAir: r6(maxAir), boostCount, trickCount,
  }));
}
function samplePeriodic(arr: number[], u: number): number {
  const n = arr.length;
  if (!n) return 0;
  const x = (((u % 1) + 1) % 1) * n;
  const i0 = Math.floor(x) % n, i1 = (i0 + 1) % n, f = x - Math.floor(x);
  return arr[i0] * (1 - f) + arr[i1] * f;
}

class V4Driver {
  private prevFlip = 1;
  private raceTick = 0;
  constructor(private kart: KartPhysics, private cfg: V4Config) {}

  update(trackTime: number): Controls {
    const k = this.kart, tr = k.track, p = k.projection, c = emptyControls();
    const tick = this.raceTick++;
    if (k.finished) return c;
    const u = p.t, len = tr.length, cfg = this.cfg, sc = tr.shortcut;
    const sec = Math.floor((((u % 1) + 1) % 1) * NSEC) % NSEC;

    let targetX = 0, targetZ = 0, onShortcutApproach = false, inPreEntry = false, insideShortcut = false, distToSc = 999;

    if (cfg.useShortcut && sc) {
      const distToEntry = (sc.start - u + 1) % 1;
      inPreEntry = distToEntry > 0 && distToEntry <= cfg.shortcutPreLead;
      if (inPreEntry || (u >= sc.start && u <= sc.end - cfg.shortcutExitLead)) {
        onShortcutApproach = true;
        const dx = sc.b.x - sc.a.x, dz = sc.b.z - sc.a.z, chordLen = Math.hypot(dx, dz), rx = dz / chordLen, rz = -dx / chordLen;
        const f = clamp(((k.position.x - sc.a.x) * dx + (k.position.z - sc.a.z) * dz) / (dx * dx + dz * dz), 0, 1);
        distToSc = Math.hypot(k.position.x - (sc.a.x + dx * f), k.position.z - (sc.a.z + dz * f));
        if (f > 0.004 && f < 0.996 && distToSc < 2.5) insideShortcut = true;
        const fTarget = Math.min(1.06, f + Math.max(5, cfg.shortcutLookahead) / chordLen);
        if (inPreEntry && !insideShortcut) {
          const eb = clamp(1 - distToEntry / cfg.shortcutPreLead, 0, 1);
          const ef = cfg.shortcutEntryBias * eb;
          const scLane = cfg.shortcutEntryLane * (1 - eb) + cfg.shortcutTargetLane * eb;
          targetX = sc.a.x + dx * ef + rx * scLane; targetZ = sc.a.z + dz * ef + rz * scLane;
        } else if (fTarget <= 1.0) {
          targetX = sc.a.x + dx * fTarget + rx * cfg.shortcutTargetLane; targetZ = sc.a.z + dz * fTarget + rz * cfg.shortcutTargetLane;
        } else {
          const pt = tr.point(sc.end + ((fTarget - 1.0) * chordLen) / len, cfg.shortcutExitLane);
          targetX = pt.x; targetZ = pt.z;
        }
      }
    }

    if (!onShortcutApproach) {
      const lookOff = samplePeriodic(cfg.secLookOff, u);
      const look = Math.max(4.0, cfg.lookaheadBase + lookOff + Math.abs(k.speed) * cfg.lookaheadSpeed);
      const uTarget = u + look / len;
      const nowTan = p.sample.tangent;
      const tan1 = tr.at(u + cfg.apexLook1 / len).tangent, tan2 = tr.at(u + cfg.apexLook2 / len).tangent;
      const cross1 = nowTan.x * tan1.z - nowTan.z * tan1.x, cross2 = nowTan.x * tan2.z - nowTan.z * tan2.x;
      const c1 = Math.acos(clamp(nowTan.dot(tan1), -1, 1)), c2 = Math.acos(clamp(nowTan.dot(tan2), -1, 1));
      let lane = ((cross1 >= 0 ? -1 : 1) * c1 + (cross2 >= 0 ? -1 : 1) * c2 * 0.5) * cfg.apexGain * 6.0;
      if (cfg.sectorCount > 0 && cfg.sectorLanes.length === cfg.sectorCount) lane += samplePeriodic(cfg.sectorLanes, uTarget);
      lane += samplePeriodic(cfg.secLaneOff, uTarget);
      const mLane = clamp(cfg.maxLane + (cfg.secMaxLane[sec] || 0), 3.0, 7.8);
      lane = clamp(lane, -mLane, mLane);
      if (cfg.useBoostPads) {
        for (const bt of tr.boostTs) {
          let ahead = bt - u; if (ahead < -0.5) ahead += 1;
          const am = ahead * len;
          if (am > -1.0 && am < cfg.boostPadRange) { lane = clamp(lane, -cfg.boostPadMaxLane, cfg.boostPadMaxLane); break; }
        }
      }
      for (const obstacle of tr.obstacles) {
        let ahead = obstacle.t - u; if (ahead < 0) ahead += 1;
        const am = ahead * len;
        if (am < cfg.obstacleLookDist && am > -2) {
          const pos = obstacle.body.translation(), s = tr.at(obstacle.t);
          const obsSide = (pos.x - s.p.x) * s.right.x + (pos.z - s.p.z) * s.right.z;
          const tArrive = Math.max(0, am / Math.max(12, Math.abs(k.speed)));
          const obsPred = Math.sin((trackTime + tArrive) * 1.05 + obstacle.phase) * 6;
          if (Math.abs(lane - obsPred) < 3.4 || Math.abs(lane - obsSide) < 3.4) {
            lane = ((obsSide + obsPred) * 0.5 >= 0) ? -cfg.obstacleMargin : cfg.obstacleMargin;
          }
        }
      }
      lane = clamp(lane, -mLane, mLane);
      const pt = tr.point(uTarget, lane);
      targetX = pt.x; targetZ = pt.z;
    }

    const angle = Math.atan2(targetX - k.position.x, targetZ - k.position.z);
    const vel = k.body.linvel(), hSpd = Math.hypot(vel.x, vel.z);
    const velHeading = hSpd > 3 ? Math.atan2(vel.x, vel.z) : k.yaw;
    const yawErr = wrapAngle(angle - k.yaw), velErr = wrapAngle(angle - velHeading);
    const effErr = yawErr * (1 - cfg.slipBlend) + velErr * cfg.slipBlend;
    const gMult = onShortcutApproach ? 1.0 : (cfg.secGainMult[sec] || 1.0);
    const baseSteer = clamp(-effErr * (onShortcutApproach ? cfg.shortcutSteerGain : cfg.steerGain * gMult), -1, 1);

    c.throttle = 1;
    c.brake = (!insideShortcut && Math.abs(yawErr) > cfg.brakeErrorMin && k.speed > 18) ? 0.45 : 0;

    const inScUnsafe = insideShortcut && (!cfg.driftInShortcut || distToSc > cfg.driftShortcutLimit);
    const inPreUnsafe = inPreEntry && !insideShortcut && !cfg.driftInPreShortcut;
    const offEdgeUnsafe = !p.shortcut && p.distance > tr.halfWidth - cfg.driftEmergencyMargin;
    const secDrop = cfg.secNoDrift[sec] === 1 && k.boost > 0.1;
    const dLvl = (cfg.secDriftLvl[sec] || 0) > 0 ? cfg.secDriftLvl[sec] : cfg.driftTargetLevel;
    const dRel = clamp(cfg.driftReleaseBoost + (cfg.secDriftRelOff[sec] || 0), 0, 0.5);
    const shouldRelease = k.drift && k.driftLevel >= dLvl && k.boost <= dRel;

    if (cfg.useDriftBoost && k.speed > 8.1 && k.stun <= 0 && !inScUnsafe && !inPreUnsafe && !offEdgeUnsafe && !secDrop) {
      if (shouldRelease) { c.drift = false; c.steer = baseSteer; }
      else {
        c.drift = true;
        const diff = baseSteer - k.steering;
        if (Math.abs(diff) > cfg.pwmDeadband) { this.prevFlip = diff >= 0 ? 1 : -1; c.steer = this.prevFlip * cfg.pwmGain; }
        else { this.prevFlip = -this.prevFlip; c.steer = this.prevFlip * cfg.pwmGain; }
      }
    } else {
      c.drift = false; c.steer = baseSteer;
    }

    if ((cfg.lap1TrickAtTick ?? -1) >= 0 && tick === cfg.lap1TrickAtTick && k.grounded && k.jumpCooldown === 0) {
      c.jump = true;
    } else if (cfg.useRampJump && !onShortcutApproach && u > cfg.rampJumpMinU && u < cfg.rampJumpMaxU && k.grounded && k.jumpCooldown === 0 && Math.abs(yawErr) < 0.3) {
      c.jump = true;
    } else if (cfg.useRampJump2 && !onShortcutApproach && u > (cfg.rampJump2MinU ?? 0.5) && u < (cfg.rampJump2MaxU ?? 0.52) && k.grounded && k.jumpCooldown === 0 && Math.abs(yawErr) < 0.3) {
      c.jump = true;
    } else if (cfg.useAirTrick && !k.grounded && k.airTime > 0.12 && !k.trick && k.jumpCooldown === 0) {
      c.jump = true;
    }
    return c;
  }
}

interface SimResult {
  kartId: string; seed: number; finished: boolean; finishTime: number; lap: number; lapTimes: number[];
  frames: number; countdownTicks: number; resets: number; maxAir: number; boostCount: number; boostActiveTicks: number;
  trickCount: number; releasedBoostCount: number; boostPadCount: number; shortcutTicks: number; offroadTicks: number;
  trackLength: number; actions: string[]; determinismHash: string; actionsSha256: string; avgSpeed: number;
}

function runSim(kartId: string, mode: "tas" | "replay", seed: number, cfg: V4Config, replayActions?: string[], record = true, maxSearchTicks = MAX_RACE_TICKS, abortOnInvalid = false): SimResult {
  const spec = KARTS.find((x) => x.id === kartId)!;
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); world.timestep = DT;
  const track = new Track(world, undefined, false);
  const kart = new KartPhysics(0, spec, world, track);
  const race = new RaceManager([kart], "time");
  const fixedStep = new FixedStep();
  const empty = emptyControls();
  for (let i = 0; i < SETTLE_TICKS; i++) { track.update(DT, 0); kart.preStep(DT, empty, false); world.step(); kart.postStep(DT); }
  race.start();
  let countdownTicks = 0, globalTick = 0;
  while (race.state === "countdown" && countdownTicks < 400) {
    fixedStep.advance(DT, (stepDt) => { track.update(stepDt, globalTick * stepDt); kart.preStep(stepDt, empty, false); world.step(); kart.postStep(stepDt); race.step(stepDt); globalTick++; });
    countdownTicks++;
  }
  const tas = mode === "tas" ? new V4Driver(kart, cfg) : null;
  const actions: string[] = [];
  let resets = 0, frames = 0, maxAir = 0, boostCount = 0, boostActiveTicks = 0, trickCount = 0, releasedBoostCount = 0, boostPadCount = 0, shortcutTicks = 0, offroadTicks = 0, speedSum = 0;
  let prevBoost = kart.boost, prevPadCd = kart.boostPadCooldown, prevTrick = kart.trick;
  const maxTicks = replayActions ? replayActions.length : maxSearchTicks;
  for (let i = 0; i < maxTicks; i++) {
    const ctrl = mode === "replay" ? decodeAction(replayActions![i]) : decodeAction(encodeAction(tas!.update(globalTick * DT)));
    if (record) actions.push(encodeAction(ctrl));
    fixedStep.advance(DT, (stepDt) => {
      track.update(stepDt, globalTick * stepDt);
      if (kart.needsReset) { kart.reset(); resets++; }
      kart.preStep(stepDt, kart.finished ? empty : ctrl, !kart.finished);
      world.step(); kart.postStep(stepDt); race.step(stepDt); globalTick++;
    });
    frames++; speedSum += kart.speed;
    if (!kart.grounded) maxAir = Math.max(maxAir, kart.airTime);
    if (kart.boost > 0) boostActiveTicks++;
    if (kart.releasedBoost > 0) releasedBoostCount++;
    if (kart.boostPadCooldown > prevPadCd + 0.5) boostPadCount++;
    if (kart.trick && !prevTrick) trickCount++;
    if (kart.boost > prevBoost + 0.05) boostCount++;
    if (kart.projection.shortcut) shortcutTicks++;
    const offLimit = kart.projection.shortcut ? 2.5 : track.halfWidth;
    if (kart.projection.distance > offLimit) offroadTicks++;
    prevBoost = kart.boost; prevPadCd = kart.boostPadCooldown; prevTrick = kart.trick;
    if (kart.finished) break;
    if (abortOnInvalid && (resets > 0 || offroadTicks > 0)) break;
  }
  const actionsSha256 = sha256Hex(JSON.stringify(actions));
  const determinismHash = canonicalStateHash(kart, race, frames, resets, maxAir, boostCount, trickCount);
  const trackLength = track.length;
  world.free();
  return {
    kartId, seed, finished: kart.finished, finishTime: Math.round(kart.finishTime * 1e6) / 1e6,
    lap: kart.lap, lapTimes: kart.lapTimes.map((t) => Math.round(t * 1e6) / 1e6),
    frames, countdownTicks, resets, maxAir: Math.round(maxAir * 1e4) / 1e4,
    boostCount, boostActiveTicks, trickCount, releasedBoostCount, boostPadCount, shortcutTicks,
    offroadTicks, trackLength: Math.round(trackLength * 1e3) / 1e3, actions, determinismHash, actionsSha256,
    avgSpeed: Math.round((speedSum / Math.max(1, frames)) * 100) / 100,
  };
}

function normalize(raw: any): V4Config {
  return {
    ...raw,
    sectorCount: raw.sectorCount || 0,
    sectorLanes: raw.sectorLanes || [],
    secLaneOff: raw.secLaneOff || zArr(NSEC, 0),
    secLookOff: raw.secLookOff || zArr(NSEC, 0),
    secNoDrift: raw.secNoDrift || zArr(NSEC, 0),
    secGainMult: raw.secGainMult || zArr(NSEC, 1.0),
    secMaxLane: raw.secMaxLane || zArr(NSEC, 0),
    secDriftRelOff: raw.secDriftRelOff || zArr(NSEC, 0),
    secDriftLvl: raw.secDriftLvl || zArr(NSEC, 0),
    useRampJump2: raw.useRampJump2 ?? false,
    rampJump2MinU: raw.rampJump2MinU ?? 0.5,
    rampJump2MaxU: raw.rampJump2MaxU ?? 0.52,
    lap1TrickAtTick: raw.lap1TrickAtTick ?? -1,
  };
}

function cloneCfg(c: V4Config): V4Config {
  return {
    ...c,
    sectorLanes: [...c.sectorLanes],
    secLaneOff: [...c.secLaneOff],
    secLookOff: [...c.secLookOff],
    secNoDrift: [...c.secNoDrift],
    secGainMult: [...c.secGainMult],
    secMaxLane: [...c.secMaxLane],
    secDriftRelOff: [...c.secDriftRelOff],
    secDriftLvl: [...c.secDriftLvl],
  };
}

function writeVerifiedJson(r: SimResult, cfg: V4Config | null, outPath: string, noteExtra: string, seed: number, kartId: string) {
  const v = runSim(kartId, "replay", seed, cfg || normalize({}), r.actions, true);
  if (!v.finished || v.resets !== 0 || v.offroadTicks !== 0 || v.finishTime !== r.finishTime || v.frames !== r.frames || v.determinismHash !== r.determinismHash || v.actionsSha256 !== r.actionsSha256) {
    throw new Error(`DOUBLE-RUN MISMATCH for ${kartId}: f=${v.finished} r=${v.resets} o=${v.offroadTicks} t=${v.finishTime}/${r.finishTime}`);
  }
  const levelId = `valley_time_${kartId}_3lap`;
  const boostPct = Math.round((r.boostActiveTicks / Math.max(1, r.frames)) * 10000) / 100;
  const json = {
    schema_version: "1.0", game_id: "ext_js_pocket_turbo_kingdom", commit_sha: COMMIT_SHA,
    level_id: levelId, rng_seed: r.seed, tick_rate_hz: TICK_RATE_HZ, actions: r.actions,
    final_score: r.finishTime, frames_or_moves: r.frames, metric_label: "seconds", higher_is_better: false,
    determinism_hash: r.determinismHash, actions_sha256: r.actionsSha256, agent_id: "tas_v4",
    verified_at: new Date().toISOString(), verified_double_run: true,
    notes: `TAS v4 (${noteExtra}) on zhangxiaohe-2016/pocket-turbo-kingdom (${COMMIT_SHA}) headless Rapier3D FixedStep (60 Hz), 3-lap time trial (${kartId}); double-run verified.`,
    extra: {
      repo_url: REPO_URL, commit_sha_full: COMMIT_SHA, track_name: "发条蘑菇山谷", track_length_m: r.trackLength,
      kart_id: r.kartId, mode: "time", laps_target: LAPS, checkpoints_per_lap: CHECKPOINTS,
      finished: r.finished, lap_completed: r.lap, lap_times_sec: r.lapTimes,
      settle_ticks: SETTLE_TICKS, countdown_ticks: r.countdownTicks, resets: r.resets, crashes: r.resets,
      max_air_sec: r.maxAir, boost_events: r.boostCount, boost_active_ticks: r.boostActiveTicks,
      boost_uptime_pct: boostPct, avg_speed_mps: r.avgSpeed, mini_turbo_releases: r.releasedBoostCount,
      boost_pad_hits: r.boostPadCount, air_tricks: r.trickCount, shortcut_ticks: r.shortcutTicks,
      offroad_ticks: r.offroadTicks,
      action_encoding: "throttle(0|1),brake(0|1),steer(-1.00..1.00),drift(0|1),jump(0|1)",
      ...(cfg ? { solver_config: cfg } : {}),
    },
  };
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(json, null, 2) + "\n", "utf8");
  return { kartId, finishTime: r.finishTime, frames: r.frames, lapTimes: r.lapTimes, resets: r.resets, offroad: r.offroadTicks, boostPct, avgSpeed: r.avgSpeed, sc: r.shortcutTicks, pads: r.boostPadCount, tricks: r.trickCount, mt: r.releasedBoostCount, det: r.determinismHash, sha: r.actionsSha256, verified_double_run: true, out: outPath };
}

function parseArgs(argv: string[]) {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith("--")) { const k = argv[i].slice(2); args[k] = (argv[i + 1] && !argv[i + 1].startsWith("--")) ? argv[++i] : "true"; }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  await RAPIER.init();
  const mode = args.mode || "opt", kartId = args.kart || "pip", seed = Number(args.seed || "42");

  if (mode === "save") {
    const cfg = normalize(JSON.parse(fs.readFileSync(args.cfgfile!, "utf8")));
    const r = runSim(kartId, "tas", seed, cfg, undefined, true);
    const out = writeVerifiedJson(r, cfg, args.out!, "global+sector drift/boost/corner-entry refinement + 1-bit PWM wiggle-drift + chord shortcut + air-trick", seed, kartId);
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  if (mode === "eval") {
    const cfg = normalize(JSON.parse(fs.readFileSync(args.cfgfile!, "utf8")));
    const r = runSim(kartId, "tas", seed, cfg, undefined, false, 4500, false);
    console.log(JSON.stringify({ kartId, finished: r.finished, finishTime: r.finishTime, frames: r.frames, lapTimes: r.lapTimes, resets: r.resets, offroad: r.offroadTicks, boostPct: Math.round((r.boostActiveTicks / Math.max(1, r.frames)) * 10000) / 100, avgSpeed: r.avgSpeed, sc: r.shortcutTicks, pads: r.boostPadCount, tricks: r.trickCount, mt: r.releasedBoostCount }));
    return;
  }

  if (mode === "tape_beam") {
    const baseJson = JSON.parse(fs.readFileSync(args.replay!, "utf8"));
    let bestActions: string[] = [...baseJson.actions];
    const baseCfg = baseJson.extra?.solver_config ? normalize(baseJson.extra.solver_config) : null;
    let bestRes = runSim(kartId, "replay", seed, baseCfg || normalize({}), bestActions, false, 4500, false);
    const startTime = bestRes.finishTime;
    const startFrames = bestRes.frames;
    const iters = Number(args.iters || "260");
    let rng = Number(args.rseed || "4242") >>> 0;
    const rand = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };
    const winStart = Number(args.winstart || "0");
    const winEnd = Number(args.winend || String(bestActions.length));
    let improved = 0;

    for (let i = 0; i < iters; i++) {
      const cand = [...bestActions];
      const n = cand.length;
      const hi = Math.min(n - 2, winEnd);
      const lo = Math.max(0, winStart);
      if (hi <= lo + 4) break;
      const t0 = lo + Math.floor(rand() * (hi - lo));
      const kind = rand();

      if (kind < 0.35) {
        // Shift drift release/start boundary by 1-3 ticks
        let found = -1;
        for (let k = t0; k < Math.min(hi, t0 + 80); k++) {
          if (cand[k].split(",")[3] !== cand[k + 1].split(",")[3]) { found = k; break; }
        }
        if (found >= 2 && found < n - 3) {
          const shift = rand() < 0.5 ? -1 : 1;
          const mag = 1 + Math.floor(rand() * 3);
          const p = cand[found].split(",");
          const newDr = p[3];
          for (let d = 1; d <= mag; d++) {
            const idx = found + shift * d;
            if (idx >= 0 && idx < n) {
              const q = cand[idx].split(",");
              q[3] = shift > 0 ? newDr : (newDr === "1" ? "0" : "1");
              cand[idx] = q.join(",");
            }
          }
        }
      } else if (kind < 0.72) {
        // Local steering nudge in a 4..20 tick window
        const len = 4 + Math.floor(rand() * 17);
        const delta = (rand() < 0.5 ? -1 : 1) * (0.04 + rand() * 0.22);
        for (let k = t0; k < Math.min(n, t0 + len); k++) {
          const q = cand[k].split(",");
          const st = round2(clamp(Number(q[2]) + delta, -1, 1));
          q[2] = st.toFixed(2);
          cand[k] = q.join(",");
        }
      } else if (kind < 0.88) {
        // Flip drift off/on for 1..6 ticks (grip modulation for tight corners)
        const len = 1 + Math.floor(rand() * 6);
        const val = rand() < 0.5 ? "0" : "1";
        for (let k = t0; k < Math.min(n, t0 + len); k++) {
          const q = cand[k].split(",");
          q[3] = val;
          cand[k] = q.join(",");
        }
      } else {
        // Insert or shift a jump tick for potential air-trick boost
        const q = cand[t0].split(",");
        q[4] = q[4] === "1" ? "0" : "1";
        cand[t0] = q.join(",");
      }

      const r = runSim(kartId, "replay", seed, baseCfg || normalize({}), cand, false, bestRes.frames - 1, true);
      if (r.finished && r.resets === 0 && r.offroadTicks === 0 && r.finishTime < bestRes.finishTime) {
        bestRes = r;
        bestActions = cand;
        improved++;
      }
    }

    if (args.out && improved > 0) {
      const out = writeVerifiedJson({ ...bestRes, actions: bestActions }, baseCfg, args.out, "v4 local segment beam refinement on drift/steer/jump tape", seed, kartId);
      console.log(JSON.stringify({ ...out, startTime, startFrames, improved }));
    } else {
      console.log(JSON.stringify({ kartId, startTime, startFrames, finishTime: bestRes.finishTime, frames: bestRes.frames, improved }));
    }
    return;
  }

  // mode === "opt": global + per-sector coordinate/evolutionary optimization
  const cfg = normalize(JSON.parse(fs.readFileSync(args.cfgfile!, "utf8")));
  const iters = Number(args.iters || "200");
  let rng = Number(args.rseed || "12345") >>> 0;
  const rand = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };
  const gauss = () => (rand() + rand() + rand() + rand() - 2) * 0.7;

  let bestCfg = cloneCfg(cfg);
  let bestRes = runSim(kartId, "tas", seed, bestCfg, undefined, false, 4000, false);
  const startTime = bestRes.finishTime;
  const startValid = bestRes.finished && bestRes.resets === 0 && bestRes.offroadTicks === 0;
  let improved = 0;

  for (let i = 0; i < iters; i++) {
    const scale = i < iters * 0.35 ? 1.0 : (i < iters * 0.7 ? 0.5 : 0.25);
    const t = cloneCfg(bestCfg);
    const modePick = rand();

    if (modePick < 0.35) {
      // Global drift / boost / shortcut / corner-entry tuning
      const k = 1 + Math.floor(rand() * 2);
      for (let m = 0; m < k; m++) {
        const w = Math.floor(rand() * 20);
        if (w === 0) t.lookaheadBase = clamp(t.lookaheadBase + gauss() * 1.5 * scale, 4, 18);
        else if (w === 1) t.lookaheadSpeed = clamp(t.lookaheadSpeed + gauss() * 0.08 * scale, 0.05, 0.55);
        else if (w === 2) t.steerGain = clamp(t.steerGain + gauss() * 0.8 * scale, 1.4, 7.5);
        else if (w === 3) t.slipBlend = clamp(t.slipBlend + gauss() * 0.25 * scale, 0, 1);
        else if (w === 4) t.maxLane = clamp(t.maxLane + gauss() * 0.8 * scale, 3.2, 7.75);
        else if (w === 5) t.apexGain = clamp(t.apexGain + gauss() * 1.4 * scale, 0.5, 11);
        else if (w === 6) t.apexLook1 = clamp(t.apexLook1 + gauss() * 4.0 * scale, 5, 32);
        else if (w === 7) t.apexLook2 = clamp(t.apexLook2 + gauss() * 8.0 * scale, 16, 72);
        else if (w === 8) t.shortcutPreLead = clamp(t.shortcutPreLead + gauss() * 0.008 * scale, 0.015, 0.075);
        else if (w === 9) t.shortcutEntryBias = clamp(t.shortcutEntryBias + gauss() * 0.03 * scale, 0, 0.22);
        else if (w === 10) t.shortcutExitLead = clamp(t.shortcutExitLead + gauss() * 0.005 * scale, 0, 0.03);
        else if (w === 11) t.shortcutSteerGain = clamp(t.shortcutSteerGain + gauss() * 1.0 * scale, 1.8, 8.5);
        else if (w === 12) t.shortcutLookahead = clamp(t.shortcutLookahead + gauss() * 4.0 * scale, 6, 30);
        else if (w === 13) t.shortcutTargetLane = clamp(t.shortcutTargetLane + gauss() * 0.5 * scale, -1.5, 1.5);
        else if (w === 14) t.shortcutEntryLane = clamp(t.shortcutEntryLane + gauss() * 0.5 * scale, -1.5, 1.5);
        else if (w === 15) t.shortcutExitLane = clamp(t.shortcutExitLane + gauss() * 0.5 * scale, -1.5, 1.5);
        else if (w === 16) t.driftReleaseBoost = clamp(t.driftReleaseBoost + gauss() * 0.06 * scale, 0, 0.35);
        else if (w === 17) t.driftEmergencyMargin = clamp(t.driftEmergencyMargin + gauss() * 0.3 * scale, 0.0, 2.0);
        else if (w === 18) t.boostPadMaxLane = clamp(t.boostPadMaxLane + gauss() * 0.4 * scale, 2.0, 4.98);
        else if (w === 19) t.driftShortcutLimit = clamp(t.driftShortcutLimit + gauss() * 0.25 * scale, 1.2, 2.48);
      }
      if (rand() < 0.06) t.useRampJump = !t.useRampJump;
      if (rand() < 0.06) t.useAirTrick = true;
      if (rand() < 0.05) t.driftInShortcut = !t.driftInShortcut;
    } else {
      // Per-sector closed-loop refinement
      const s = Math.floor(rand() * NSEC);
      const kind = rand();
      if (kind < 0.22) t.secLookOff[s] = clamp(t.secLookOff[s] + gauss() * 3.0 * scale, -6.0, 8.0);
      else if (kind < 0.44) t.secGainMult[s] = clamp(t.secGainMult[s] + gauss() * 0.4 * scale, 0.45, 2.2);
      else if (kind < 0.66) t.secLaneOff[s] = clamp(t.secLaneOff[s] + gauss() * 1.3 * scale, -4.5, 4.5);
      else if (kind < 0.80) t.secMaxLane[s] = clamp(t.secMaxLane[s] + gauss() * 1.1 * scale, -2.5, 2.8);
      else if (kind < 0.90) t.secDriftRelOff[s] = clamp(t.secDriftRelOff[s] + gauss() * 0.1 * scale, -0.1, 0.35);
      else if (kind < 0.96) t.secNoDrift[s] = t.secNoDrift[s] ? 0 : 1;
      else t.secDriftLvl[s] = t.secDriftLvl[s] === 0 ? 2 : (t.secDriftLvl[s] === 2 ? 1 : 0);

      if (rand() < 0.35) {
        const s2 = (s + 1) % NSEC;
        t.secLookOff[s2] = clamp(t.secLookOff[s2] + gauss() * 2.0 * scale, -6.0, 8.0);
        t.secLaneOff[s2] = clamp(t.secLaneOff[s2] + gauss() * 0.9 * scale, -4.5, 4.5);
      }
    }

    const r = runSim(kartId, "tas", seed, t, undefined, false, (bestRes.finished && bestRes.resets === 0 && bestRes.offroadTicks === 0) ? bestRes.frames - 1 : 4000, true);
    const rValid = r.finished && r.resets === 0 && r.offroadTicks === 0;
    const bValid = bestRes.finished && bestRes.resets === 0 && bestRes.offroadTicks === 0;
    if ((rValid && !bValid) || (rValid && bValid && r.finishTime < bestRes.finishTime)) {
      bestRes = r; bestCfg = t; improved++;
    }
  }

  if (args.outcfg) fs.writeFileSync(args.outcfg, JSON.stringify(bestCfg, null, 2));
  console.log(JSON.stringify({ kartId, startTime, startValid, finishTime: bestRes.finishTime, frames: bestRes.frames, lapTimes: bestRes.lapTimes, improved, boostPct: Math.round((bestRes.boostActiveTicks / Math.max(1, bestRes.frames)) * 10000) / 100, avgSpeed: bestRes.avgSpeed, sc: bestRes.shortcutTicks, pads: bestRes.boostPadCount, tricks: bestRes.trickCount, mt: bestRes.releasedBoostCount, resets: bestRes.resets, offroad: bestRes.offroadTicks, cfg: bestCfg }));
}

main().catch((err) => { console.error(err); process.exit(1); });
