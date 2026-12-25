import fs from "node:fs";
import path from "node:path";
import { createAdapter } from "./adapter.mjs";

const COMMIT_SHA = "53938e3e8af0fa0f9cc7a5b9d014ea293bc2288d";
const OUT_DIR = process.env.OUT_DIR || "/tmp/otb_night_rally/runs";
const SEEDS = (process.env.SEEDS || "42,99").split(",").map((s) => Number(s.trim()));

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

function forwardXZ(st) {
  return {
    fx: -2 * (st.qx * st.qz + st.qw * st.qy),
    fz: 2 * (st.qx * st.qx + st.qy * st.qy) - 1,
  };
}

function buildSpeedProfile(stage, latAccelScale = 1.0, brakeDecel = 9.8) {
  const n = Math.ceil(stage.length) + 1;
  const v = new Float64Array(n);
  const pt = {};
  for (let s = 0; s < n; s++) {
    stage.pointAt(s, pt);
    let aLat = 11.2;
    if (pt.surface === "gravel") aLat = 8.8;
    else if (pt.surface === "mud") aLat = 7.4;
    else if (pt.surface === "grass") aLat = 6.2;
    aLat *= latAccelScale;
    const k = Math.max(Math.abs(pt.curvature), 1e-4);
    v[s] = Math.min(60, Math.sqrt(aLat / k));
  }
  for (let s = n - 2; s >= 0; s--) {
    stage.pointAt(s, pt);
    const effBrake = Math.max(5.5, brakeDecel + (pt.grade || 0) * 9.81);
    const vPrev = Math.sqrt(v[s + 1] * v[s + 1] + 2 * effBrake);
    if (vPrev < v[s]) v[s] = vPrev;
  }
  return v;
}

function computeGuidedInput(stage, st, vLim, lookCfg = {}) {
  const speed = Math.max(0, st.forwardSpeed);
  const lookDist = clamp((lookCfg.baseLook ?? 6.5) + speed * (lookCfg.speedLook ?? 0.34), 6.0, 26.0);
  const targetPt = stage.pointAt(Math.min(stage.length, st.s + lookDist), {});
  const curPt = stage.pointAt(st.s, {});

  const apexBias = clamp(targetPt.curvature * (curPt.width * 18), -curPt.width * 0.25, curPt.width * 0.25);
  const tx = targetPt.x + Math.cos(targetPt.heading) * apexBias;
  const tz = targetPt.z + Math.sin(targetPt.heading) * apexBias;
  const desiredHeading = Math.atan2(tx - st.x, -(tz - st.z));
  const { fx, fz } = forwardXZ(st);
  const headingErr = wrapAngle(desiredHeading - Math.atan2(fx, -fz));
  const steer = clamp(headingErr * (lookCfg.steerGain ?? 2.35), -1, 1);

  const sIdx = clamp(Math.round(st.s), 0, vLim.length - 1);
  const vTarget = vLim[sIdx] * (lookCfg.speedScale ?? 1.0);
  const diff = vTarget - speed;

  let throttle = 0;
  let brake = 0;
  if (diff > 1.2) throttle = 1;
  else if (diff > -0.6) throttle = clamp((diff + 0.6) / 1.8, 0.2, 1);
  else if (diff > -3.5) brake = clamp((-diff - 0.6) / 3.2, 0.15, 0.9);
  else brake = 1;
  if (Math.abs(headingErr) > 0.7 && speed > 10) throttle *= 0.25;

  return { throttle, brake, steer, handbrake: 0 };
}

function quantizeInput(inp) {
  return [
    Math.round(clamp(inp.throttle, 0, 1) * 127),
    Math.round(clamp(inp.brake, 0, 1) * 127),
    Math.round(clamp(inp.steer, -1, 1) * 127),
    inp.handbrake ? 1 : 0,
  ];
}

function runBaseline(adapter, stage) {
  const session = adapter.createSession(stage, "Grippy");
  const flatInputs = [];
  const inp = { throttle: 1, brake: 0, steer: 0, handbrake: 0 };
  const q = quantizeInput(inp);
  for (let i = 0; i < 120 * 150; i++) {
    session.step(inp);
    flatInputs.push(q[0], q[1], q[2], q[3]);
    if (session.run.finished || session.run.needsRestart) break;
  }
  return { session, flatInputs };
}

function evalSafetyTier(crashed, hitTree, maxOff) {
  if (crashed) return 3;
  if (hitTree) return 2;
  if (maxOff > 0.25) return 2;
  if (maxOff > 0.02) return 1;
  return 0;
}

function runMpcBeam(adapter, stage, cfg) {
  const session = adapter.createSession(stage, "Grippy");
  const vLim = buildSpeedProfile(stage, cfg.latAccelScale, cfg.brakeDecel);
  const flatInputs = [];
  const CHUNK = cfg.chunkTicks;
  const ROLLOUT = cfg.rolloutTicks;
  const MAX_STEPS = 120 * 150;
  const lookCfg = cfg.lookCfg;
  const evalTemp = adapter.createSession(stage, "Grippy");

  let stepCount = 0;
  let chunkIdx = 0;
  const tStart = performance.now();

  while (stepCount < MAX_STEPS) {
    if (session.run.finished || session.run.needsRestart) break;
    const baseSnap = session.snapshot();
    const st = session.run.state;
    const baseInp = computeGuidedInput(stage, st, vLim, lookCfg);
    const baseTreeHits = baseSnap.treeHits;

    // Check braking envelope: only allow aggressive full-throttle override if safely below envelope
    const sIdx = clamp(Math.round(st.s), 0, vLim.length - 1);
    const vEnv = vLim[sIdx];
    const hasMargin = st.forwardSpeed < vEnv + 0.6;

    const candidates = [
      baseInp,
      { throttle: baseInp.throttle, brake: baseInp.brake, steer: clamp(baseInp.steer - 0.14, -1, 1), handbrake: 0 },
      { throttle: baseInp.throttle, brake: baseInp.brake, steer: clamp(baseInp.steer + 0.14, -1, 1), handbrake: 0 },
      { throttle: baseInp.throttle, brake: baseInp.brake, steer: clamp(baseInp.steer - 0.26, -1, 1), handbrake: 0 },
      { throttle: baseInp.throttle, brake: baseInp.brake, steer: clamp(baseInp.steer + 0.26, -1, 1), handbrake: 0 },
    ];
    if (hasMargin) {
      candidates.push({ throttle: 1.0, brake: 0.0, steer: baseInp.steer, handbrake: 0 });
      candidates.push({ throttle: 1.0, brake: 0.0, steer: clamp(baseInp.steer - 0.12, -1, 1), handbrake: 0 });
      candidates.push({ throttle: 1.0, brake: 0.0, steer: clamp(baseInp.steer + 0.12, -1, 1), handbrake: 0 });
    }
    candidates.push({ throttle: 0.0, brake: 0.75, steer: baseInp.steer, handbrake: 0 });

    const scored = [];
    for (const cand of candidates) {
      evalTemp.restore(baseSnap);
      let crashed = false, hitTree = false, maxOff = 0, finished = false;
      const runChunk = Math.min(CHUNK, MAX_STEPS - stepCount);
      for (let k = 0; k < runChunk; k++) {
        evalTemp.step(cand);
        const es = evalTemp.run.state;
        const off = Math.max(0, Math.abs(es.lateral) - stage.pointAt(es.s).width / 2);
        if (off > maxOff) maxOff = off;
        if (evalTemp.getStats().treeHits > baseTreeHits) hitTree = true;
        if (evalTemp.run.needsRestart || es.upright < 0.72) { crashed = true; break; }
        if (evalTemp.run.finished) { finished = true; break; }
      }
      if (!crashed && !finished) {
        for (let r = 0; r < ROLLOUT; r += 4) {
          const ri = computeGuidedInput(stage, evalTemp.run.state, vLim, lookCfg);
          for (let j = 0; j < 4; j++) {
            evalTemp.step(ri);
            const es = evalTemp.run.state;
            const off = Math.max(0, Math.abs(es.lateral) - stage.pointAt(es.s).width / 2);
            if (off > maxOff) maxOff = off;
            if (evalTemp.getStats().treeHits > baseTreeHits) hitTree = true;
            if (evalTemp.run.needsRestart || es.upright < 0.72) { crashed = true; break; }
            if (evalTemp.run.finished) { finished = true; break; }
          }
          if (crashed || finished) break;
        }
      }
      const endSt = evalTemp.run.state;
      const tier = evalSafetyTier(crashed, hitTree, maxOff);
      let metric = (endSt.s - st.s) * 4.0 + endSt.forwardSpeed * 0.4 - Math.abs(endSt.slideAngle) * 1.0;
      if (finished) metric += 5000 - evalTemp.run.time * 40;
      if (tier >= 2) metric -= maxOff * 80 + (hitTree ? 3000 : 0);
      scored.push({ cand, tier, metric, maxOff, finished, crashed, hitTree });
    }

    scored.sort((a, b) => {
      if (a.tier !== b.tier) return a.tier - b.tier;
      return b.metric - a.metric;
    });

    const bestCand = scored[0].cand;
    const q = quantizeInput(bestCand);
    const runChunk = Math.min(CHUNK, MAX_STEPS - stepCount);
    for (let k = 0; k < runChunk; k++) {
      session.step(bestCand);
      flatInputs.push(q[0], q[1], q[2], q[3]);
      stepCount++;
      if (session.run.finished || session.run.needsRestart) break;
    }
    chunkIdx++;
    if (chunkIdx % 250 === 0) {
      const sum = session.getSummary();
      console.log(`  [prog] chunk=${chunkIdx} s=${sum.s.toFixed(1)}m t=${sum.time.toFixed(2)}s spd=${sum.speed.toFixed(1)} off=${sum.maxOffRoad.toFixed(2)} hits=${sum.treeHits} ms=${(performance.now()-tStart).toFixed(0)}`);
    }
  }
  return { session, flatInputs };
}

function buildReplayJson({ seed, agentId, canonical, hash, rleActions }) {
  const finished = canonical.finished;
  return {
    schema_version: "1.0",
    game_id: "ext_js_night_rally",
    commit_sha: COMMIT_SHA,
    level_id: `stage_seed_${seed}`,
    rng_seed: seed,
    tick_rate_hz: 120,
    actions: rleActions,
    final_score: finished ? Number(canonical.time.toFixed(6)) : Number(canonical.s.toFixed(4)),
    frames_or_moves: canonical.steps,
    metric_label: finished ? "stage_time_seconds" : "progress_meters",
    higher_is_better: !finished,
    determinism_hash: hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: "RLE-encoded quantized inputs [ticks, throttle_q127, brake_q127, steer_q127, handbrake]. Double-run verified via upstream playBack().",
    extra: {
      finished: canonical.finished,
      needs_restart: canonical.needsRestart,
      stage_time_s: Number(canonical.time.toFixed(6)),
      start_step: canonical.startStep,
      finish_step: canonical.finishStep,
      progress_m: Number(canonical.s.toFixed(4)),
      lateral_m: Number(canonical.lateral.toFixed(4)),
      upright: Number(canonical.upright.toFixed(6)),
      tree_hits: canonical.treeHits,
      max_tree_hit_speed_mps: Number(canonical.maxTreeHitSpeed.toFixed(4)),
      max_off_road_m: Number(canonical.maxOffRoad.toFixed(4)),
      max_speed_mps: Number(canonical.maxSpeed.toFixed(4)),
      rle_segments: rleActions.length,
      preset: "Grippy",
    },
  };
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const adapter = await createAdapter();
  const report = [];

  for (const seed of SEEDS) {
    const t0 = performance.now();
    const stage = adapter.loadStage(seed);
    console.log(`\n=== SEED ${seed} (length=${stage.length}m, startS=${stage.startS}, finishS=${stage.finishS}, trees=${stage.trees.length}, load=${(performance.now()-t0).toFixed(0)}ms) ===`);
    const baseParams = adapter.upstream.defaultParams();

    // 1. Baseline (constant full throttle, zero steer)
    const tb0 = performance.now();
    const base = runBaseline(adapter, stage);
    const tb1 = performance.now();
    const bv1 = adapter.verifyReplay(adapter.loadStage(seed), baseParams, base.flatInputs);
    const bv2 = adapter.verifyReplay(adapter.loadStage(seed), baseParams, base.flatInputs);
    if (bv1.hash !== bv2.hash) throw new Error(`Baseline non-deterministic on seed ${seed}`);
    const baseRle = adapter.rleEncodeInputs(base.flatInputs);
    fs.writeFileSync(
      path.join(OUT_DIR, `ext_js_night_rally_baseline_seed${seed}.json`),
      JSON.stringify(buildReplayJson({ seed, agentId: "full_throttle_baseline", canonical: bv1.canonical, hash: bv1.hash, rleActions: baseRle }), null, 2),
    );
    console.log(`[baseline] finished=${bv1.canonical.finished} s=${bv1.canonical.s.toFixed(2)}m time=${bv1.canonical.time.toFixed(3)}s steps=${bv1.canonical.steps} hits=${bv1.canonical.treeHits} maxOff=${bv1.canonical.maxOffRoad.toFixed(2)}m ms=${(tb1-tb0).toFixed(0)} hash=${bv1.hash}`);

    // 2. Rolling Envelope-Aware Safety-First MPC / Beam Racing TAS
    const cfg = {
      latAccelScale: Number(process.env.LAT_SCALE || 1.0),
      brakeDecel: Number(process.env.BRAKE_DECEL || 9.8),
      chunkTicks: Number(process.env.CHUNK_TICKS || 10),
      rolloutTicks: Number(process.env.ROLLOUT_TICKS || 180),
      lookCfg: { baseLook: 6.5, speedLook: 0.34, steerGain: 2.35, speedScale: 1.0 },
    };
    const tm0 = performance.now();
    const mpc = runMpcBeam(adapter, stage, cfg);
    const tm1 = performance.now();
    const mv1 = adapter.verifyReplay(adapter.loadStage(seed), baseParams, mpc.flatInputs);
    const mv2 = adapter.verifyReplay(adapter.loadStage(seed), baseParams, mpc.flatInputs);
    if (mv1.hash !== mv2.hash) throw new Error(`MPC non-deterministic on seed ${seed}`);
    const mpcRle = adapter.rleEncodeInputs(mpc.flatInputs);
    fs.writeFileSync(
      path.join(OUT_DIR, `ext_js_night_rally_mpc_beam_seed${seed}.json`),
      JSON.stringify(buildReplayJson({ seed, agentId: "mpc_beam_racing_tas", canonical: mv1.canonical, hash: mv1.hash, rleActions: mpcRle }), null, 2),
    );
    console.log(`[mpc_beam] finished=${mv1.canonical.finished} s=${mv1.canonical.s.toFixed(2)}m time=${mv1.canonical.time.toFixed(3)}s steps=${mv1.canonical.steps} hits=${mv1.canonical.treeHits} maxOff=${mv1.canonical.maxOffRoad.toFixed(2)}m maxSpd=${mv1.canonical.maxSpeed.toFixed(2)}m/s rle=${mpcRle.length} ms=${(tm1-tm0).toFixed(0)} hash=${mv1.hash}`);

    report.push({ seed, baseline: bv1.canonical, baseHash: bv1.hash, mpc: mv1.canonical, mpcHash: mv1.hash, cfg });
  }

  fs.writeFileSync(path.join(OUT_DIR, "report.json"), JSON.stringify(report, null, 2));
}

main().catch((err) => { console.error(err); process.exit(1); });
