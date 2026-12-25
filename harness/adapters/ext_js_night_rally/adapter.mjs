import crypto from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_REPO = process.env.NIGHT_RALLY_DIR || "/tmp/otb_night_rally/night-rally";

async function loadUpstream(repoDir = DEFAULT_REPO) {
  const abs = path.resolve(repoDir);
  const [stageMod, carMod, paramsMod, runMod] = await Promise.all([
    import(pathToFileURL(path.join(abs, "src/stage/stage.js")).href),
    import(pathToFileURL(path.join(abs, "src/handling/car.js")).href),
    import(pathToFileURL(path.join(abs, "src/handling/params.js")).href),
    import(pathToFileURL(path.join(abs, "src/handling/run.js")).href),
  ]);
  return {
    createStage: stageMod.createStage,
    DT: carMod.DT,
    copyState: carMod.copyState,
    createCarState: carMod.createCarState,
    readInput: carMod.readInput,
    stepCar: carMod.stepCar,
    defaultParams: paramsMod.defaultParams,
    presetParams: paramsMod.presetParams,
    createRun: runMod.createRun,
    playBack: runMod.playBack,
  };
}

export async function createAdapter(repoDir = DEFAULT_REPO) {
  const upstream = await loadUpstream(repoDir);

  function loadStage(seed = 42) {
    return upstream.createStage(seed);
  }

  function createSession(stage, preset = "Grippy") {
    const params = preset === "Grippy"
      ? upstream.defaultParams()
      : upstream.presetParams(preset);
    const run = upstream.createRun(stage, params);
    let treeHits = 0;
    let maxTreeHitSpeed = 0;
    let maxOffRoad = 0;
    let maxSpeed = 0;

    function updateStats() {
      const st = run.state;
      const roadHalf = stage.pointAt(st.s).width / 2;
      const off = Math.max(0, Math.abs(st.lateral) - roadHalf);
      if (off > maxOffRoad) maxOffRoad = off;
      if (st.speed > maxSpeed) maxSpeed = st.speed;
      if (st.hitTree > 0) {
        treeHits++;
        if (st.hitTree > maxTreeHitSpeed) maxTreeHitSpeed = st.hitTree;
      }
    }

    return {
      upstream,
      stage,
      params,
      run,
      step(input) {
        run.step(input);
        updateStats();
        return run.state;
      },
      snapshot() {
        return {
          state: upstream.copyState(run.state, {}),
          steps: run.steps,
          startStep: run.startStep,
          finishStep: run.finishStep,
          treeHits,
          maxTreeHitSpeed,
          maxOffRoad,
          maxSpeed,
        };
      },
      restore(snap) {
        upstream.copyState(snap.state, run.state);
        run.steps = snap.steps;
        run.startStep = snap.startStep;
        run.finishStep = snap.finishStep;
        treeHits = snap.treeHits;
        maxTreeHitSpeed = snap.maxTreeHitSpeed;
        maxOffRoad = snap.maxOffRoad;
        maxSpeed = snap.maxSpeed;
      },
      getStats() {
        return { treeHits, maxTreeHitSpeed, maxOffRoad, maxSpeed };
      },
      getSummary() {
        const st = run.state;
        const pt = stage.pointAt(st.s);
        return {
          seed: stage.seed,
          steps: run.steps,
          startStep: run.startStep,
          finishStep: run.finishStep,
          time: run.time,
          finished: run.finished,
          needsRestart: run.needsRestart,
          s: st.s,
          finishS: stage.finishS,
          progressRatio: Math.min(1, Math.max(0, (st.s - stage.startS) / (stage.finishS - stage.startS))),
          lateral: st.lateral,
          offRoad: Math.max(0, Math.abs(st.lateral) - pt.width / 2),
          speed: st.speed,
          forwardSpeed: st.forwardSpeed,
          upright: st.upright,
          treeHits,
          maxTreeHitSpeed,
          maxOffRoad,
          maxSpeed,
        };
      },
    };
  }

  function rleEncodeInputs(flatInputs) {
    const rle = [];
    for (let i = 0; i < flatInputs.length; i += 4) {
      const t = flatInputs[i];
      const b = flatInputs[i + 1];
      const s = flatInputs[i + 2];
      const hb = flatInputs[i + 3];
      const last = rle[rle.length - 1];
      if (last && last[1] === t && last[2] === b && last[3] === s && last[4] === hb) {
        last[0]++;
      } else {
        rle.push([1, t, b, s, hb]);
      }
    }
    return rle;
  }

  function rleDecodeInputs(rle) {
    const flat = [];
    for (const [count, t, b, s, hb] of rle) {
      for (let i = 0; i < count; i++) {
        flat.push(t, b, s, hb);
      }
    }
    return flat;
  }

  function verifyReplay(stage, params, flatInputs) {
    const recording = {
      seed: stage.seed,
      inputs: flatInputs,
      numbers: [{ step: 0, values: { ...params } }],
    };
    const run = upstream.playBack(stage, recording);
    // Re-count tree hits cleanly by running createRun on fresh state
    const check = upstream.createRun(stage, { ...params });
    let treeHits = 0;
    let maxTreeHitSpeed = 0;
    let maxOffRoad = 0;
    let maxSpeed = 0;
    const inp = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
    for (let i = 0; i < flatInputs.length; i += 4) {
      inp.throttle = flatInputs[i] / 127;
      inp.brake = flatInputs[i + 1] / 127;
      inp.steer = flatInputs[i + 2] / 127;
      inp.handbrake = flatInputs[i + 3];
      check.step(inp);
      const st = check.state;
      const off = Math.max(0, Math.abs(st.lateral) - stage.pointAt(st.s).width / 2);
      if (off > maxOffRoad) maxOffRoad = off;
      if (st.speed > maxSpeed) maxSpeed = st.speed;
      if (st.hitTree > 0) {
        treeHits++;
        if (st.hitTree > maxTreeHitSpeed) maxTreeHitSpeed = st.hitTree;
      }
    }
    const st = run.state;
    const canonical = {
      seed: stage.seed,
      steps: run.steps,
      startStep: run.startStep,
      finishStep: run.finishStep,
      finished: run.finished,
      needsRestart: run.needsRestart,
      time: run.time,
      s: st.s,
      lateral: st.lateral,
      x: st.x,
      y: st.y,
      z: st.z,
      vx: st.vx,
      vy: st.vy,
      vz: st.vz,
      qx: st.qx,
      qy: st.qy,
      qz: st.qz,
      qw: st.qw,
      upright: st.upright,
      treeHits,
      maxTreeHitSpeed,
      maxOffRoad,
      maxSpeed,
      inputCount: flatInputs.length / 4,
    };
    const digest = crypto
      .createHash("sha256")
      .update(JSON.stringify({ canonical, inputs: rleEncodeInputs(flatInputs) }))
      .digest("hex");
    return { canonical, hash: `sha256:${digest}` };
  }

  return {
    upstream,
    loadStage,
    createSession,
    rleEncodeInputs,
    rleDecodeInputs,
    verifyReplay,
  };
}
