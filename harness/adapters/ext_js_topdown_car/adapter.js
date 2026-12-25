'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const UPSTREAM_REPO = 'ishanmanjrekar/topdown-2d-car-engine';
const PINNED_SHA = '6e0abd3895b7';
const GAME_ID = 'ext_js_topdown_car';
const TICK_RATE_HZ = 60;
const FIXED_DT = 1 / TICK_RATE_HZ;

const DEFAULT_UPSTREAM_DIR = process.env.OPEN_TAS_UPSTREAM_DIR
  || '/tmp/open-tas-ext-batch29/ishanmanjrekar_topdown-2d-car-engine';
const DEFAULT_BUNDLE_PATH = process.env.OPEN_TAS_CAR_BUNDLE
  || '/tmp/ext_js_topdown_car_build/engine.cjs';

let cachedEngine = null;

function loadUpstreamEngine() {
  if (cachedEngine) return cachedEngine;
  if (!fs.existsSync(DEFAULT_BUNDLE_PATH)) {
    const buildDir = path.dirname(DEFAULT_BUNDLE_PATH);
    fs.mkdirSync(buildDir, { recursive: true });
    const entryPath = path.join(buildDir, 'entry.ts');
    fs.writeFileSync(entryPath, [
      `export { CarPhysics } from ${JSON.stringify(path.join(DEFAULT_UPSTREAM_DIR, 'src/engine/CarPhysics'))};`,
      `export { Track } from ${JSON.stringify(path.join(DEFAULT_UPSTREAM_DIR, 'src/engine/Track'))};`,
      `export { DemoTrack } from ${JSON.stringify(path.join(DEFAULT_UPSTREAM_DIR, 'src/demo/track/DemoTrack'))};`,
      `export { CAR_PRESETS } from ${JSON.stringify(path.join(DEFAULT_UPSTREAM_DIR, 'src/demo/carPresets'))};`,
      `export { useCarConfigStore } from ${JSON.stringify(path.join(DEFAULT_UPSTREAM_DIR, 'src/stores/useCarConfigStore'))};`,
      '',
    ].join('\n'));
    const esbuildBin = path.join(DEFAULT_UPSTREAM_DIR, 'node_modules/.bin/esbuild');
    execFileSync(esbuildBin, [
      entryPath,
      '--bundle',
      '--platform=node',
      '--format=cjs',
      `--outfile=${DEFAULT_BUNDLE_PATH}`,
    ], { stdio: 'inherit' });
  }
  cachedEngine = require(DEFAULT_BUNDLE_PATH);
  return cachedEngine;
}

function mulberry32(seed) {
  let t = seed >>> 0;
  return function rand() {
    t = (t + 0x6D2B79F5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function withSeededRandom(rng, fn) {
  const orig = Math.random;
  Math.random = rng;
  try {
    return fn();
  } finally {
    Math.random = orig;
  }
}

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function encodeAction(throttle, steer) {
  const t = Math.round(clamp(throttle, -1, 1) * 100) / 100;
  const s = Math.round(clamp(steer, -1, 1) * 20) / 20; // 0.05 steer quantization
  return `${t}:${s.toFixed(2)}`;
}

function parseAction(act) {
  if (typeof act === 'string') {
    const idx = act.indexOf(':');
    if (idx !== -1) {
      return {
        throttle: clamp(parseFloat(act.slice(0, idx)) || 0, -1, 1),
        steer: clamp(parseFloat(act.slice(idx + 1)) || 0, -1, 1),
      };
    }
    // Discrete key fallback (U/D/L/R)
    const up = act.includes('U');
    const dn = act.includes('D');
    const lt = act.includes('L');
    const rt = act.includes('R');
    return {
      throttle: (up ? 1 : 0) - (dn ? 1 : 0),
      steer: (rt ? 1 : 0) - (lt ? 1 : 0),
    };
  }
  if (Array.isArray(act)) {
    return {
      throttle: clamp(Number(act[0]) || 0, -1, 1),
      steer: clamp(Number(act[1]) || 0, -1, 1),
    };
  }
  return {
    throttle: clamp(Number(act && act.throttle) || 0, -1, 1),
    steer: clamp(Number(act && act.steer) || 0, -1, 1),
  };
}

/**
 * Signed progress along a closed clockwise circuit with:
 *   West straight going North (x=xW, y: yS -> yN)
 *   North semicircle (center=(cx, yN), radius=R, angle PI -> 2*PI)
 *   East straight going South (x=xE, y: yN -> yS)
 *   South semicircle (center=(cx, yS), radius=R, angle 0 -> PI)
 * Start/finish is at (xStart, yStart) on West straight heading North.
 */
function buildOvalGeometry(opts) {
  const { cx, R, yN, yS, yStart, halfWidth } = opts;
  const straightLen = yS - yN;
  const arcLen = Math.PI * R;
  const totalLen = 2 * straightLen + 2 * arcLen;
  const sOffset = yS - yStart; // arc-length from (xW, yS) moving North to yStart

  function project(x, y) {
    let rawS = 0;
    let dist = 0;
    if (y < yN) {
      // North semicircle around (cx, yN)
      const dx = x - cx;
      const dy = y - yN;
      const r = Math.hypot(dx, dy);
      let ang = Math.atan2(dy, dx); // [-PI, 0]
      if (ang > 0) ang = ang > Math.PI / 2 ? -Math.PI : 0;
      const prog = (ang + Math.PI) / Math.PI; // 0 at West (PI), 1 at East (0)
      rawS = straightLen + clamp(prog, 0, 1) * arcLen;
      dist = r - R;
    } else if (y > yS) {
      // South semicircle around (cx, yS)
      const dx = x - cx;
      const dy = y - yS;
      const r = Math.hypot(dx, dy);
      let ang = Math.atan2(dy, dx); // [0, PI]
      if (ang < 0) ang = ang < -Math.PI / 2 ? Math.PI : 0;
      const prog = ang / Math.PI; // 0 at East (0), 1 at West (PI)
      rawS = 2 * straightLen + arcLen + clamp(prog, 0, 1) * arcLen;
      dist = r - R;
    } else if (x <= cx) {
      // West straight (heading North: yS -> yN)
      rawS = yS - y;
      dist = (cx - R) - x;
    } else {
      // East straight (heading South: yN -> yS)
      rawS = straightLen + arcLen + (y - yN);
      dist = x - (cx + R);
    }
    const lapS = ((rawS - sOffset) % totalLen + totalLen) % totalLen;
    return { lapS, dist };
  }

  function pointAt(lapS, lateralOffset = 0) {
    // lateralOffset > 0 is outward (left of clockwise motion? No: outer side of oval)
    const rawS = ((lapS + sOffset) % totalLen + totalLen) % totalLen;
    if (rawS < straightLen) {
      // West straight going North
      return {
        x: (cx - R) - lateralOffset,
        y: yS - rawS,
        tx: 0,
        ty: -1,
      };
    }
    if (rawS < straightLen + arcLen) {
      // North semicircle going clockwise: angle PI -> 2*PI
      const u = (rawS - straightLen) / arcLen;
      const ang = Math.PI + u * Math.PI;
      const r = R + lateralOffset;
      return {
        x: cx + Math.cos(ang) * r,
        y: yN + Math.sin(ang) * r,
        tx: -Math.sin(ang),
        ty: Math.cos(ang),
      };
    }
    if (rawS < 2 * straightLen + arcLen) {
      // East straight going South
      const u = rawS - (straightLen + arcLen);
      return {
        x: (cx + R) + lateralOffset,
        y: yN + u,
        tx: 0,
        ty: 1,
      };
    }
    // South semicircle going clockwise: angle 0 -> PI
    const u = (rawS - (2 * straightLen + arcLen)) / arcLen;
    const ang = u * Math.PI;
    const r = R + lateralOffset;
    return {
      x: cx + Math.cos(ang) * r,
      y: yS + Math.sin(ang) * r,
      tx: -Math.sin(ang),
      ty: Math.cos(ang),
    };
  }

  return { cx, R, yN, yS, yStart, halfWidth, straightLen, arcLen, totalLen, project, pointAt };
}

const TRACK_SPECS = {
  demo_gp_circuit: {
    id: 'demo_gp_circuit',
    trackClass: 'DemoTrack',
    presetId: 'apex-gt',
    startX: -32,
    startY: 290,
    startAngle: -Math.PI / 2,
    maxTicks: 1500, // 25.0s cap at 60 Hz
    geom: buildOvalGeometry({
      cx: 400,
      R: 400,
      yN: -500,
      yS: 750,
      yStart: 200,
      halfWidth: 120,
    }),
    checkSector(prevX, prevY, x, y, sector) {
      if (sector === 0 && y < -550 && x >= 120 && x <= 680) return 1;
      if (sector === 1 && x >= 680 && x <= 930 && y >= 100 && y <= 350) return 2;
      if (sector === 2 && y > 800 && x >= 120 && x <= 680) return 3;
      return sector;
    },
    checkFinish(prevX, prevY, x, y, sector) {
      return sector === 3 && prevY > 200 && y <= 200 && x >= -120 && x <= 120;
    },
  },
  arena_oval_circuit: {
    id: 'arena_oval_circuit',
    trackClass: 'Track',
    presetId: 'apex-gt',
    startX: -650,
    startY: 250,
    startAngle: -Math.PI / 2,
    maxTicks: 1500,
    geom: buildOvalGeometry({
      cx: 0,
      R: 650,
      yN: -350,
      yS: 350,
      yStart: 0,
      halfWidth: 260,
    }),
    checkSector(prevX, prevY, x, y, sector) {
      if (sector === 0 && y < -500 && x >= -250 && x <= 250) return 1;
      if (sector === 1 && x >= 400 && y >= -150 && y <= 200) return 2;
      if (sector === 2 && y > 500 && x >= -250 && x <= 250) return 3;
      return sector;
    },
    checkFinish(prevX, prevY, x, y, sector) {
      return sector === 3 && prevY > 0 && y <= 0 && x <= -350;
    },
  },
};

function detectWallHit(car, bounds) {
  const margin = 34;
  return (
    car.x <= bounds.minX + margin + 1e-6
    || car.x >= bounds.maxX - margin - 1e-6
    || car.y <= bounds.minY + margin + 1e-6
    || car.y >= bounds.maxY - margin - 1e-6
  );
}

function createEnv(trackId = 'demo_gp_circuit', seed = 42, presetOverride = null) {
  const spec = TRACK_SPECS[trackId];
  if (!spec) throw new Error(`Unknown trackId: ${trackId}`);
  const engine = loadUpstreamEngine();
  const presetId = presetOverride || spec.presetId;
  const preset = engine.CAR_PRESETS.find((p) => p.id === presetId);
  if (!preset) throw new Error(`Unknown presetId: ${presetId}`);

  const baseConfig = {
    ...engine.useCarConfigStore.getState(),
    ...preset.physics,
    presetId: preset.id,
  };

  const track = spec.trackClass === 'DemoTrack'
    ? new engine.DemoTrack()
    : new engine.Track();
  const car = new engine.CarPhysics(spec.startX, spec.startY, spec.startAngle);

  let rng = mulberry32(seed);
  let tick = 0;
  let sector = 0;
  let lapCompleted = false;
  let lapTick = null;
  let wallHits = 0;
  let treeHits = 0;
  let barrierHits = 0;
  let coneHits = 0;
  let offTrackTicks = 0;
  let driftTicks = 0;
  let maxSpeed = 0;
  let sumSpeed = 0;
  let maxSlipAngle = 0;
  let distanceTraveled = 0;
  let prevLapS = spec.geom.project(spec.startX, spec.startY).lapS;
  let cumulativeProgress = 0;

  function reset(newSeed = seed) {
    rng = mulberry32(newSeed);
    track.reset();
    car.reset(spec.startX, spec.startY, spec.startAngle);
    tick = 0;
    sector = 0;
    lapCompleted = false;
    lapTick = null;
    wallHits = 0;
    treeHits = 0;
    barrierHits = 0;
    coneHits = 0;
    offTrackTicks = 0;
    driftTicks = 0;
    maxSpeed = 0;
    sumSpeed = 0;
    maxSlipAngle = 0;
    distanceTraveled = 0;
    prevLapS = spec.geom.project(spec.startX, spec.startY).lapS;
    cumulativeProgress = 0;
    return getState();
  }

  function step(action) {
    const { throttle, steer } = parseAction(action);
    const prevX = car.x;
    const prevY = car.y;

    const surface = track.getSurfaceAt
      ? track.getSurfaceAt(car.x, car.y)
      : { type: 'asphalt', gripMultiplier: 1.0, dragMultiplier: 1.0 };

    const effectiveConfig = (surface.gripMultiplier < 1.0 || surface.dragMultiplier > 1.0)
      ? {
          ...baseConfig,
          driftFactor: Math.max(0.70, baseConfig.driftFactor * surface.gripMultiplier),
          naturalDrag: Math.pow(baseConfig.naturalDrag, surface.dragMultiplier),
        }
      : baseConfig;

    let preLeaves = 0;
    let preCones = 0;
    if (track.leafParticles) preLeaves = track.leafParticles.length;
    if (track.cones) {
      for (const c of track.cones) if (c.state === 'standing') preCones += 1;
    }

    withSeededRandom(rng, () => {
      car.update(FIXED_DT, throttle, steer, effectiveConfig);
      if (typeof track.update === 'function') track.update(FIXED_DT, car);
      const preBarrierVx = car.vx;
      const preBarrierVy = car.vy;
      const preBarrierX = car.x;
      const preBarrierY = car.y;
      if (typeof track.checkCollisions === 'function') track.checkCollisions(car, FIXED_DT);

      if (detectWallHit(car, track.bounds)) {
        wallHits += 1;
      }
      if (track.leafParticles && track.leafParticles.length > preLeaves) {
        treeHits += 1;
      }
      if (track.cones) {
        let postCones = 0;
        for (const c of track.cones) if (c.state === 'standing') postCones += 1;
        if (postCones < preCones) coneHits += (preCones - postCones);
      }
      // Pit wall barrier collision detection (car pushed away from barrier with velocity rebound)
      if (track.barriers && track.barriers.length > 0 && !detectWallHit(car, track.bounds) && (!track.leafParticles || track.leafParticles.length === preLeaves)) {
        if (Math.abs(car.x - preBarrierX) > 1e-4 || Math.abs(car.y - preBarrierY) > 1e-4 || Math.abs(car.vx - preBarrierVx) > 1e-4 || Math.abs(car.vy - preBarrierVy) > 1e-4) {
          barrierHits += 1;
        }
      }
    });

    const dx = car.x - car.lastX;
    const dy = car.y - car.lastY;
    const stepDist = Math.hypot(dx, dy);
    const instantDispSpeed = stepDist / FIXED_DT;
    car.lastX = car.x;
    car.lastY = car.y;
    car.displacementSpeed += (instantDispSpeed - car.displacementSpeed) * Math.min(1.0, 18 * FIXED_DT);

    tick += 1;
    distanceTraveled += stepDist;
    sumSpeed += car.speed;
    if (car.speed > maxSpeed) maxSpeed = car.speed;
    if (car.slipAngle > maxSlipAngle) maxSlipAngle = car.slipAngle;
    if (car.isDrifting) driftTicks += 1;
    if (surface.type !== 'asphalt') offTrackTicks += 1;

    sector = spec.checkSector(prevX, prevY, car.x, car.y, sector);
    if (!lapCompleted && spec.checkFinish(prevX, prevY, car.x, car.y, sector)) {
      lapCompleted = true;
      lapTick = tick;
    }

    const proj = spec.geom.project(car.x, car.y);
    let ds = proj.lapS - prevLapS;
    if (ds < -spec.geom.totalLen / 2) ds += spec.geom.totalLen;
    if (ds > spec.geom.totalLen / 2) ds -= spec.geom.totalLen;
    cumulativeProgress += ds;
    prevLapS = proj.lapS;

    return getState();
  }

  function snapshot() {
    return {
      x: car.x,
      y: car.y,
      angle: car.angle,
      vx: car.vx,
      vy: car.vy,
      angularVelocity: car.angularVelocity,
      speed: car.speed,
      lateralVelocity: car.lateralVelocity,
      longitudinalVelocity: car.longitudinalVelocity,
      slipAngle: car.slipAngle,
      isDrifting: car.isDrifting,
      frontWheelSteerAngle: car.frontWheelSteerAngle,
      lastX: car.lastX,
      lastY: car.lastY,
      displacementSpeed: car.displacementSpeed,
      tick,
      sector,
      lapCompleted,
      lapTick,
      wallHits,
      treeHits,
      barrierHits,
      coneHits,
      offTrackTicks,
      driftTicks,
      maxSpeed,
      sumSpeed,
      maxSlipAngle,
      distanceTraveled,
      prevLapS,
      cumulativeProgress,
    };
  }

  function restore(s) {
    car.x = s.x;
    car.y = s.y;
    car.angle = s.angle;
    car.vx = s.vx;
    car.vy = s.vy;
    car.angularVelocity = s.angularVelocity;
    car.speed = s.speed;
    car.lateralVelocity = s.lateralVelocity;
    car.longitudinalVelocity = s.longitudinalVelocity;
    car.slipAngle = s.slipAngle;
    car.isDrifting = s.isDrifting;
    car.frontWheelSteerAngle = s.frontWheelSteerAngle;
    car.lastX = s.lastX;
    car.lastY = s.lastY;
    car.displacementSpeed = s.displacementSpeed;
    tick = s.tick;
    sector = s.sector;
    lapCompleted = s.lapCompleted;
    lapTick = s.lapTick;
    wallHits = s.wallHits;
    treeHits = s.treeHits;
    barrierHits = s.barrierHits;
    coneHits = s.coneHits;
    offTrackTicks = s.offTrackTicks;
    driftTicks = s.driftTicks;
    maxSpeed = s.maxSpeed;
    sumSpeed = s.sumSpeed;
    maxSlipAngle = s.maxSlipAngle;
    distanceTraveled = s.distanceTraveled;
    prevLapS = s.prevLapS;
    cumulativeProgress = s.cumulativeProgress;
  }

  function getState() {
    const crashes = wallHits + treeHits + barrierHits + coneHits;
    return {
      trackId: spec.id,
      presetId: preset.id,
      tick,
      timeS: tick / TICK_RATE_HZ,
      x: car.x,
      y: car.y,
      angle: car.angle,
      vx: car.vx,
      vy: car.vy,
      speed: car.speed,
      longitudinalVelocity: car.longitudinalVelocity,
      lateralVelocity: car.lateralVelocity,
      angularVelocity: car.angularVelocity,
      slipAngle: car.slipAngle,
      isDrifting: car.isDrifting,
      sector,
      lapCompleted,
      lapTick,
      lapTimeS: lapTick !== null ? lapTick / TICK_RATE_HZ : null,
      crashes,
      wallHits,
      treeHits,
      barrierHits,
      coneHits,
      offTrackTicks,
      driftTicks,
      maxSpeed,
      avgSpeed: tick > 0 ? sumSpeed / tick : 0,
      maxSlipAngle,
      distanceTraveled,
      cumulativeProgress,
      surface: track.getSurfaceAt ? track.getSurfaceAt(car.x, car.y).type : 'asphalt',
    };
  }

  function cloneForRollout() {
    const rCar = new engine.CarPhysics(car.x, car.y, car.angle);
    rCar.vx = car.vx;
    rCar.vy = car.vy;
    rCar.angularVelocity = car.angularVelocity;
    rCar.speed = car.speed;
    rCar.lateralVelocity = car.lateralVelocity;
    rCar.longitudinalVelocity = car.longitudinalVelocity;
    rCar.slipAngle = car.slipAngle;
    rCar.isDrifting = car.isDrifting;
    return rCar;
  }

  return {
    spec,
    track,
    car,
    baseConfig,
    reset,
    step,
    snapshot,
    restore,
    getState,
    cloneForRollout,
  };
}

function replayActions(trackId, seed, actions, presetOverride = null) {
  const env = createEnv(trackId, seed, presetOverride);
  let state = env.getState();
  for (let i = 0; i < actions.length; i += 1) {
    state = env.step(actions[i]);
  }
  return state;
}

function computeDeterminismHash({ gameId, commitSha, levelId, seed, actions, finalState }) {
  const payload = {
    game_id: gameId,
    commit_sha: commitSha,
    level_id: levelId,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final: {
      tick: finalState.tick,
      x: finalState.x.toFixed(6),
      y: finalState.y.toFixed(6),
      angle: finalState.angle.toFixed(6),
      vx: finalState.vx.toFixed(6),
      vy: finalState.vy.toFixed(6),
      lapCompleted: finalState.lapCompleted,
      lapTick: finalState.lapTick,
      crashes: finalState.crashes,
      offTrackTicks: finalState.offTrackTicks,
      maxSpeed: finalState.maxSpeed.toFixed(6),
      avgSpeed: finalState.avgSpeed.toFixed(6),
      distanceTraveled: finalState.distanceTraveled.toFixed(6),
    },
  };
  return `sha256:${crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex')}`;
}

module.exports = {
  UPSTREAM_REPO,
  PINNED_SHA,
  GAME_ID,
  TICK_RATE_HZ,
  FIXED_DT,
  TRACK_SPECS,
  encodeAction,
  parseAction,
  createEnv,
  replayActions,
  computeDeterminismHash,
  loadUpstreamEngine,
};
