import crypto from "node:crypto";
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const GAME_ID = "ext_js_slotcarsim";
export const REPO_URL = "https://github.com/cschweda/slotcarsim";
export const COMMIT_SHA = "a92a13b837835f26bb9b06623c7a4cb1b0f93dcd";
export const TICK_RATE_HZ = 120;
export const DT = 1 / TICK_RATE_HZ;
export const DEFAULT_SEED = 1;
export const TRACK_NAMES = ["oval", "figure8", "daytonaSweep"];

const DEFAULT_REPO =
  process.env.SLOTCARSIM_DIR ||
  "/tmp/open-tas-ext-batch29/cschweda_slotcarsim";

const SRC_FILES = [
  "config/tuning.ts",
  "config/tracks.ts",
  "sim/math.ts",
  "sim/rng.ts",
  "sim/types.ts",
  "sim/timing.ts",
  "sim/track/pieces.ts",
  "sim/track/path.ts",
  "sim/track/builder.ts",
  "sim/car/aLatEff.ts",
  "sim/car/motor.ts",
  "sim/car/cornering.ts",
  "sim/car/deslot.ts",
  "sim/car/car.ts",
  "sim/ai/speedProfile.ts",
  "sim/ai/driver.ts",
  "sim/world.ts",
  "game/replay.ts",
];

function rewriteRelativeImports(code) {
  return code.replace(
    /((?:from|import)\s+['"])(\.\.?\/[^'"]+)(['"])/g,
    (_m, pre, spec, post) => {
      if (spec.endsWith(".mjs") || spec.endsWith(".js")) {
        return `${pre}${spec}${post}`;
      }
      return `${pre}${spec}.mjs${post}`;
    },
  );
}

let cachedModPromise = null;
let cachedRepoDir = null;

export async function loadUpstream(repoDir = DEFAULT_REPO) {
  const absRepo = path.resolve(repoDir);
  if (cachedModPromise && cachedRepoDir === absRepo) {
    return cachedModPromise;
  }
  cachedRepoDir = absRepo;
  cachedModPromise = (async () => {
    const outDir = path.join(os.tmpdir(), "otb_slotcarsim_compiled");
    fs.mkdirSync(outDir, { recursive: true });

    for (const rel of SRC_FILES) {
      const srcPath = path.join(absRepo, "src", rel);
      const raw = fs.readFileSync(srcPath, "utf8");
      const stripped = stripTypeScriptTypes(raw, {
        mode: "strip",
        sourceUrl: srcPath,
      });
      const rewritten = rewriteRelativeImports(stripped);
      const outPath = path.join(outDir, rel.replace(/\.ts$/, ".mjs"));
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, rewritten, "utf8");
    }

    const imp = (rel) => import(pathToFileURL(path.join(outDir, rel)).href);
    const [tuning, tracks, math, rng, timing, builder, aLatEff, motor, cornering, car, speedProfile, driver, world, replay] =
      await Promise.all([
        imp("config/tuning.mjs"),
        imp("config/tracks.mjs"),
        imp("sim/math.mjs"),
        imp("sim/rng.mjs"),
        imp("sim/timing.mjs"),
        imp("sim/track/builder.mjs"),
        imp("sim/car/aLatEff.mjs"),
        imp("sim/car/motor.mjs"),
        imp("sim/car/cornering.mjs"),
        imp("sim/car/car.mjs"),
        imp("sim/ai/speedProfile.mjs"),
        imp("sim/ai/driver.mjs"),
        imp("sim/world.mjs"),
        imp("game/replay.mjs"),
      ]);

    return {
      TUNING: tuning.TUNING,
      STICKINESS_LEVELS: tuning.STICKINESS_LEVELS,
      applyStickiness: tuning.applyStickiness,
      TRACKS: tracks.TRACKS,
      clamp: math.clamp,
      createRng: rng.createRng,
      createLapTimer: timing.createLapTimer,
      buildTrack: builder.buildTrack,
      aLatEff: aLatEff.aLatEff,
      maxCornerSpeed: aLatEff.maxCornerSpeed,
      carAccel: motor.carAccel,
      driveAccel: motor.driveAccel,
      brakeAccel: motor.brakeAccel,
      effectiveVolts: motor.effectiveVolts,
      stepCornering: cornering.stepCornering,
      stepCar: car.stepCar,
      buildSpeedProfile: speedProfile.buildSpeedProfile,
      createAiDriver: driver.createAiDriver,
      createSim: world.createSim,
      createReplayBuffer: replay.createReplayBuffer,
      createReplayPlayback: replay.createReplayPlayback,
    };
  })();
  return cachedModPromise;
}

export function cloneTuning(mod, stickiness = "authentic") {
  const cfg = { ...mod.TUNING };
  mod.applyStickiness(cfg, stickiness);
  return cfg;
}

export function quantizeThrottle(v) {
  const c = Math.max(0, Math.min(1, Number(v) || 0));
  return Math.round(c * 1000) / 1000;
}

export function buildTrackAndConfig(mod, trackName, stickiness = "authentic") {
  const def = mod.TRACKS[trackName];
  if (!def) {
    throw new Error(`Unknown track: ${trackName} (expected one of ${TRACK_NAMES.join(", ")})`);
  }
  const track = mod.buildTrack(def.refs);
  const cfg = cloneTuning(mod, stickiness);
  return { def, track, cfg };
}

export function runTrace(mod, trackName, actions, opts = {}) {
  const laneIndex = opts.lane ?? 0;
  const seed = opts.seed ?? DEFAULT_SEED;
  const targetLaps = opts.targetLaps ?? 3;
  const stickiness = opts.stickiness ?? "authentic";
  const { def, track, cfg } = buildTrackAndConfig(mod, trackName, stickiness);

  const sim = mod.createSim({
    track,
    cars: [{ lane: laneIndex, controlled: "input" }],
    cfg,
    seed,
  });

  const maxTicks = actions.length;
  const capacitySec = Math.max(6, (maxTicks + 120) / TICK_RATE_HZ);
  const replayBuf = mod.createReplayBuffer(capacitySec, DT);

  const hasher = crypto.createHash("sha256");
  hasher.update(`${GAME_ID}|${COMMIT_SHA}|${trackName}|lane=${laneIndex}|seed=${seed}|laps=${targetLaps}|stick=${stickiness}\n`);

  const lapEvents = [];
  const lapTicks = [];
  let deslots = 0;
  let reslots = 0;
  let maxSpeed = 0;
  let speedSum = 0;
  let maxALatFiltered = 0;
  let maxHardTicks = 0;
  let ticksRun = 0;
  let finishedTick = null;

  for (let tick = 0; tick < maxTicks; tick++) {
    const throttle = quantizeThrottle(actions[tick]);
    const events = sim.step(DT, tick, [{ throttle }]);
    const st = sim.carStates()[0];
    replayBuf.record(sim.carStates(), throttle);

    ticksRun = tick + 1;
    if (st.v > maxSpeed) maxSpeed = st.v;
    speedSum += st.v;
    if (st.aLatFiltered > maxALatFiltered) maxALatFiltered = st.aLatFiltered;
    if (st.hardTicks > maxHardTicks) maxHardTicks = st.hardTicks;

    hasher.update(
      `${tick}:${throttle.toFixed(3)}|${st.s.toFixed(6)},${st.v.toFixed(6)},${st.aLatFiltered.toFixed(6)},${st.slideYaw.toFixed(6)},${st.hardTicks},${st.phase},${st.lapCount}\n`,
    );

    for (const ev of events) {
      if (ev.type === "lap") {
        lapEvents.push(ev);
        lapTicks.push(tick + 1);
        hasher.update(`EV:lap:${ev.lapNumber}:${ev.lapTimeSec.toFixed(8)}\n`);
        if (ev.lapNumber >= targetLaps && finishedTick === null) {
          finishedTick = tick + 1;
        }
      } else if (ev.type === "deslot") {
        deslots += 1;
        hasher.update(`EV:deslot:${ev.atS.toFixed(6)}:${ev.speed.toFixed(6)}\n`);
      } else if (ev.type === "reslot") {
        reslots += 1;
        hasher.update(`EV:reslot\n`);
      }
    }

    if (finishedTick !== null) {
      break;
    }
  }

  const frames = replayBuf.window(capacitySec);
  const pb = mod.createReplayPlayback(frames, { dt: DT, speed: 0.5 });
  pb.advance(0);
  const pbInitProgress = pb.cursor().progress;

  const laneLen = sim.laneFor(0).totalLength;
  const lapDurationsTicks = lapTicks.map((t, i) => (i === 0 ? t : t - lapTicks[i - 1]));
  const lapTimesSec = lapEvents.map((e) => e.lapTimeSec);
  const bestLapTicks = lapDurationsTicks.length > 0 ? Math.min(...lapDurationsTicks) : null;
  const bestLapSec = lapTimesSec.length > 0 ? Math.min(...lapTimesSec) : null;
  const totalTimeSec = finishedTick !== null ? finishedTick * DT : ticksRun * DT;
  const avgSpeed = ticksRun > 0 ? speedSum / ticksRun : 0;

  return {
    trackName,
    trackDisplayName: def.name,
    laneIndex,
    laneLengthM: laneLen,
    seed,
    targetLaps,
    stickiness,
    completed: finishedTick !== null,
    finishedTick,
    ticksRun,
    totalTimeSec,
    lapTicks,
    lapDurationsTicks,
    lapTimesSec,
    bestLapTicks,
    bestLapSec,
    deslots,
    reslots,
    avgSpeedMps: avgSpeed,
    maxSpeedMps: maxSpeed,
    maxALatFiltered,
    maxHardTicks,
    replayBufferSize: replayBuf.size(),
    replayPlaybackInitProgress: pbInitProgress,
    determinismHash: `sha256:${hasher.digest("hex")}`,
    usedActions: actions.slice(0, ticksRun).map(quantizeThrottle),
  };
}

export function runAiBaseline(mod, trackName, opts = {}) {
  const laneIndex = opts.lane ?? 0;
  const seed = opts.seed ?? DEFAULT_SEED;
  const targetLaps = opts.targetLaps ?? 3;
  const stickiness = opts.stickiness ?? "authentic";
  const difficulty = opts.difficulty ?? 1.0;
  const maxTicks = opts.maxTicks ?? 120 * 25;

  const { track, cfg } = buildTrackAndConfig(mod, trackName, stickiness);
  const lane = track.lanes[laneIndex];
  const driver = mod.createAiDriver(lane, cfg, difficulty, mod.createRng(seed * 31 + 0));
  const sim = mod.createSim({
    track,
    cars: [{ lane: laneIndex, controlled: "input" }],
    cfg,
    seed,
  });

  const actions = [];
  for (let tick = 0; tick < maxTicks; tick++) {
    const st = sim.carStates()[0];
    const t = quantizeThrottle(driver.throttleFor(st, DT));
    actions.push(t);
    const events = sim.step(DT, tick, [{ throttle: t }]);
    if (events.some((e) => e.type === "lap" && e.lapNumber >= targetLaps)) {
      break;
    }
  }
  return runTrace(mod, trackName, actions, { lane: laneIndex, seed, targetLaps, stickiness });
}

export function verifyDoubleRun(mod, trackName, actions, opts = {}) {
  const r1 = runTrace(mod, trackName, actions, opts);
  const r2 = runTrace(mod, trackName, actions, opts);
  if (r1.determinismHash !== r2.determinismHash) {
    throw new Error(
      `Determinism mismatch on ${trackName}: ${r1.determinismHash} !== ${r2.determinismHash}`,
    );
  }
  return { result: r1, doubleRunMatch: true };
}

export function rleEncodeActions(actions) {
  if (!actions.length) return [];
  const out = [];
  let prev = quantizeThrottle(actions[0]);
  let count = 1;
  for (let i = 1; i < actions.length; i++) {
    const cur = quantizeThrottle(actions[i]);
    if (cur === prev) {
      count += 1;
    } else {
      out.push([prev, count]);
      prev = cur;
      count = 1;
    }
  }
  out.push([prev, count]);
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const mod = await loadUpstream();
  console.log("Loaded cschweda/slotcarsim upstream modules OK.");
  for (const trackName of TRACK_NAMES) {
    const res = runAiBaseline(mod, trackName, { targetLaps: 3, difficulty: 1.0 });
    const { doubleRunMatch } = verifyDoubleRun(mod, trackName, res.usedActions, { targetLaps: 3 });
    console.log(
      `${trackName}: completed=${res.completed} totalTicks=${res.finishedTick} lapDurations=${JSON.stringify(res.lapDurationsTicks)} bestLap=${res.bestLapSec?.toFixed(4)}s deslots=${res.deslots} avgV=${res.avgSpeedMps.toFixed(3)} maxV=${res.maxSpeedMps.toFixed(3)} doubleRun=${doubleRunMatch} hash=${res.determinismHash.slice(0, 19)}...`,
    );
  }
}
