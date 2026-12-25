import crypto from "node:crypto";
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const REPO_URL = "https://github.com/Blizzeq/neuro-racer-lab";
export const COMMIT_SHA = "e9ff8a81d339c9d15411b041873470e84e1d8226";
export const TICK_RATE_HZ = 60;
export const TRACK_NAMES = ["preset", "oval", "kidney", "technical"];

const DEFAULT_REPO =
  process.env.NEURO_RACER_LAB_DIR ||
  "/tmp/open-tas-ext-batch26/Blizzeq__neuro-racer-lab/neuro-racer-lab-main";

const LIB_FILES = [
  "geometry.ts",
  "trackIndex.ts",
  "benchmarkTracks.ts",
  "curriculum.ts",
  "neural.ts",
  "simulation.ts",
];

function rewriteRelativeImports(code) {
  return code
    .replace(
      /(from\s+['"])(\.\/[A-Za-z0-9_-]+)(['"])/g,
      (_m, pre, spec, post) => `${pre}${spec}.mjs${post}`,
    )
    .replace(
      /(import\s+['"])(\.\/[A-Za-z0-9_-]+)(['"])/g,
      (_m, pre, spec, post) => `${pre}${spec}.mjs${post}`,
    );
}

function compileUpstreamToTemp(repoDir) {
  const absRepo = path.resolve(repoDir);
  const srcLib = path.join(absRepo, "src", "lib");
  const outDir = path.join(os.tmpdir(), "otb_neuro_racer_lab_compiled");
  fs.mkdirSync(outDir, { recursive: true });

  // Deterministic direct-control shim hooked into evaluateNetwork inside simulation.mjs.
  // When activeControl is null, it delegates directly to upstream neural.mjs evaluateNetwork.
  const shimPath = path.join(outDir, "control_shim.mjs");
  fs.writeFileSync(
    shimPath,
    `import { evaluateNetwork as upstreamEvaluateNetwork } from "./neural.mjs";
export let activeControl = null;
export function setActiveControl(pair) {
  activeControl = pair;
}
export function evaluateNetwork(weights, inputs) {
  if (activeControl !== null) {
    return [activeControl[0], activeControl[1]];
  }
  return upstreamEvaluateNetwork(weights, inputs);
}
`,
    "utf8",
  );

  for (const file of LIB_FILES) {
    const src = fs.readFileSync(path.join(srcLib, file), "utf8");
    let js = stripTypeScriptTypes(src, { mode: "transform", sourceUrl: file });
    js = rewriteRelativeImports(js);
    if (file === "simulation.ts") {
      js = js.replace(
        /import\s*\{\s*calculateFitness\s*,\s*evaluateNetwork\s*\}\s*from\s*["']\.\/neural\.mjs["'];/,
        'import { calculateFitness } from "./neural.mjs";\nimport { evaluateNetwork } from "./control_shim.mjs";',
      );
      if (!js.includes("control_shim.mjs")) {
        throw new Error("Failed to hook evaluateNetwork in compiled simulation.mjs");
      }
    }
    const outPath = path.join(outDir, file.replace(/\.ts$/, ".mjs"));
    fs.writeFileSync(outPath, js, "utf8");
  }

  return outDir;
}

export async function createAdapter(repoDir = DEFAULT_REPO) {
  const outDir = compileUpstreamToTemp(repoDir);
  const [geom, trackIdx, bench, neural, sim, shim] = await Promise.all([
    import(pathToFileURL(path.join(outDir, "geometry.mjs")).href),
    import(pathToFileURL(path.join(outDir, "trackIndex.mjs")).href),
    import(pathToFileURL(path.join(outDir, "benchmarkTracks.mjs")).href),
    import(pathToFileURL(path.join(outDir, "neural.mjs")).href),
    import(pathToFileURL(path.join(outDir, "simulation.mjs")).href),
    import(pathToFileURL(path.join(outDir, "control_shim.mjs")).href),
  ]);

  const ZERO_GENOME = {
    id: "tas-direct-control",
    generation: 0,
    score: 0,
    completedLap: false,
    bestLapTicks: null,
    weights: new Array(neural.GENOME_WEIGHT_COUNT).fill(0),
  };

  function loadTrack(name = "preset") {
    if (!TRACK_NAMES.includes(name)) {
      throw new Error(`Unknown track "${name}". Expected one of: ${TRACK_NAMES.join(", ")}`);
    }
    const raw =
      name === "preset"
        ? geom.createPresetTrack()
        : geom.generateTrack(bench.BENCHMARK_TRACKS[name], geom.DEFAULT_TRACK_WIDTH, name);
    // Replace non-deterministic Date.now/Math.random track id with deterministic name-based id.
    const track = { ...raw, id: `neuro-racer-${name}` };
    const index = trackIdx.buildTrackIndex(track);
    const start = { kind: "fullLap", pose: track.spawnPose };
    const refLapTicks = sim.estimateReferenceLapTicks(index);
    return { name, track, index, start, refLapTicks };
  }

  function createCarState(trackInfo, lateralOffset = 0) {
    return sim.createCar(trackInfo.index, ZERO_GENOME, trackInfo.start, 0, lateralOffset);
  }

  function cloneCar(car) {
    return {
      ...car,
      sensors: new Float64Array(car.sensors),
      trail: [],
      replay: [],
    };
  }

  function quantize(v) {
    return Math.max(-127, Math.min(127, Math.round(v * 127)));
  }

  function stepControl(trackInfo, car, steer, throttle, keepHistory = false) {
    shim.setActiveControl([steer, throttle]);
    try {
      sim.stepCar(trackInfo.index, car);
      if (!keepHistory) {
        if (car.trail.length > 0) car.trail.length = 0;
        if (car.replay.length > 0) car.replay.length = 0;
      }
    } finally {
      shim.setActiveControl(null);
    }
    return car;
  }

  function stepControlQ(trackInfo, car, steerQ, throttleQ, keepHistory = false) {
    return stepControl(trackInfo, car, steerQ / 127, throttleQ / 127, keepHistory);
  }

  function rleEncode(flatPairs) {
    const rle = [];
    for (let i = 0; i < flatPairs.length; i += 2) {
      const s = flatPairs[i];
      const t = flatPairs[i + 1];
      const last = rle[rle.length - 1];
      if (last && last[1] === s && last[2] === t) {
        last[0] += 1;
      } else {
        rle.push([1, s, t]);
      }
    }
    return rle;
  }

  function rleDecode(rle) {
    const flat = [];
    for (const [count, s, t] of rle) {
      for (let i = 0; i < count; i += 1) {
        flat.push(s, t);
      }
    }
    return flat;
  }

  function replayAndHash(trackInfo, flatPairs) {
    const car = createCarState(trackInfo, 0);
    let maxSpeed = 0;
    let speedSum = 0;
    let speedSamples = 0;
    let minClearance = Number.POSITIVE_INFINITY;
    let wallProximityTicks = 0;
    const safeClearance = Math.max(sim.CAR_RADIUS * 3.5, trackInfo.track.width * 0.16);

    for (let i = 0; i < flatPairs.length; i += 2) {
      if (!car.alive) break;
      const sQ = flatPairs[i];
      const tQ = flatPairs[i + 1];
      stepControlQ(trackInfo, car, sQ, tQ, false);
      if (car.alive) {
        if (car.speed > maxSpeed) maxSpeed = car.speed;
        speedSum += car.speed;
        speedSamples += 1;
      }
      let cMin = Number.POSITIVE_INFINITY;
      for (let k = 0; k < car.sensors.length; k += 1) {
        if (car.sensors[k] < cMin) cMin = car.sensors[k];
      }
      if (cMin < minClearance) minClearance = cMin;
      if (cMin < safeClearance) wallProximityTicks += 1;
    }

    const rle = rleEncode(flatPairs);
    const crashes = car.outcome === "crashed" ? 1 : 0;
    const completed = car.outcome === "lap";
    const progressRatio = sim.carProgressRatio(trackInfo.index, car);
    const avgSpeed = speedSamples > 0 ? speedSum / speedSamples : 0;
    const lapTimeS = car.lapTicks !== null ? car.lapTicks / TICK_RATE_HZ : null;

    const canonical = {
      track: trackInfo.name,
      trackLength: trackInfo.index.length,
      trackWidth: trackInfo.track.width,
      outcome: car.outcome,
      completed,
      crashes,
      ticks: car.age,
      lapTicks: car.lapTicks,
      lapTimeS,
      refLapTicks: trackInfo.refLapTicks,
      progress: car.bestProgress,
      progressRatio,
      x: car.x,
      y: car.y,
      angle: car.angle,
      vx: car.vx,
      vy: car.vy,
      avgSpeed,
      maxSpeed,
      minClearance,
      wallProximityTicks,
      wallPenalty: car.wallPenalty,
      fitness: sim.scoreCar(trackInfo.index, car),
      inputCount: flatPairs.length / 2,
    };

    const hash = crypto
      .createHash("sha256")
      .update(JSON.stringify({ canonical, actions: rle }))
      .digest("hex");

    return { canonical, rle, hash: `sha256:${hash}` };
  }

  return {
    geom,
    trackIdx,
    sim,
    neural,
    loadTrack,
    createCarState,
    cloneCar,
    quantize,
    stepControl,
    stepControlQ,
    rleEncode,
    rleDecode,
    replayAndHash,
  };
}
