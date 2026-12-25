#!/usr/bin/env node
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import {
  ACTION_LEFT_FLIP,
  ACTION_LEFT_STEER,
  ACTION_RIGHT_FLIP,
  ACTION_RIGHT_STEER,
  GAME_ID,
  KaijuPinballSim,
  LEVEL_ID,
  TICK_RATE_HZ,
  UPSTREAM_COMMIT,
  UPSTREAM_REPO,
  makeRng,
  replayActions,
} from "./adapter.mjs";

const MAX_TICKS = 10800;

function rankValue(s, targetClear = true) {
  let bonus = 0;
  if (s.balls_lost === 0) bonus += 1e9;
  else bonus -= s.balls_lost * 2e8;
  if (targetClear) {
    if (s.blocks_destroyed >= s.total_blocks) bonus += 5e8;
    else bonus -= (s.total_blocks - s.blocks_destroyed) * 5e6;
  }
  if (s.ticks >= MAX_TICKS && s.state === "ended" && s.time_left_s <= 0.001) {
    bonus += 2e8;
  } else {
    bonus += s.ticks * 1e4;
  }
  return bonus + s.score;
}

function chooseTargetV2(sim, p, phase) {
  const b = sim.ball;
  let bestX = phase === 0 ? p.defaultTargetX : p.defaultTargetX2;
  let bestScore = -1e12;

  const padW = phase === 0 ? p.padWeight : p.padWeight2;
  const bumperW = phase === 0 ? p.bumperWeight : p.bumperWeight2;
  const solidW = phase === 0 ? p.solidWeight : p.solidWeight2;
  const fragileW = phase === 0 ? p.fragileWeight : p.fragileWeight2;
  const sideBias = phase === 0 ? p.sideBias : p.sideBias2;
  const onlyAhead = phase === 0 ? p.onlyAhead : p.onlyAhead2;

  if (padW > 0 && b.z > p.padMinZ) {
    for (let i = 0; i < sim.pads.length; i++) {
      const pad = sim.pads[i];
      if (pad.cooldown > 0.25) continue;
      const dx = pad.x - b.x;
      const dz = pad.z - b.z;
      const dist = Math.hypot(dx, dz) + 0.5;
      const val = padW / dist + (dz > 0 ? 1.8 : 0);
      if (val > bestScore) {
        bestScore = val;
        bestX = pad.x;
      }
    }
  }

  for (let i = 0; i < sim.blocks.length; i++) {
    const blk = sim.blocks[i];
    if (!blk.active) continue;
    let w = 0;
    if (blk.kind === "bumper") {
      w = bumperW;
      if (blk.bumperCooldown > 0.08) w *= 0.35;
    } else if (blk.kind === "solid") {
      w = solidW;
    } else {
      w = fragileW;
    }
    if (w <= 0) continue;

    const dx = blk.cx - b.x;
    const dz = blk.cz - b.z;
    if (onlyAhead && dz * (b.vz >= 0 ? 1 : -1) < -2.2) continue;
    const dist = Math.hypot(dx, dz) + 0.7;
    let val = w / dist;
    if (sideBias !== 0) val += Math.sign(sideBias) * blk.cx * Math.abs(sideBias) * 0.05;
    if (val > bestScore) {
      bestScore = val;
      bestX = blk.cx;
    }
  }

  return bestX;
}

function runPolicyV2(seed, p) {
  const sim = new KaijuPinballSim(seed);
  const actions = new Uint8Array(MAX_TICKS);
  let leftCD = 0;
  let rightCD = 0;
  let n = 0;

  while (sim.state === "playing" && n < MAX_TICKS) {
    let mask = 0;
    const b = sim.ball;
    const t = sim.ticks;
    if (leftCD > 0) leftCD--;
    if (rightCD > 0) rightCD--;

    if (b.active && sim.respawnTimer <= 0) {
      // Flipper logic (left flipper has asymmetric upstream boost!)
      const flipZ = t < p.phaseTick ? p.flipZ : p.flipZ2;
      if (b.z > flipZ && b.vz > p.flipMinVz) {
        if (b.x <= p.leftMaxX && b.x >= p.leftMinX && leftCD === 0) {
          mask |= ACTION_LEFT_FLIP;
          leftCD = p.leftCD;
        }
        if (b.x >= p.rightMinX && b.x <= p.rightMaxX && rightCD === 0) {
          mask |= ACTION_RIGHT_FLIP;
          rightCD = p.rightCD;
        }
      }
      // Emergency save near drain
      if (b.z > p.saveFlipZ && b.vz > 0) {
        if (b.x <= 1.2 && b.x >= -4.8 && leftCD === 0) {
          mask |= ACTION_LEFT_FLIP;
          leftCD = Math.min(4, p.leftCD);
        }
        if (b.x >= -1.2 && b.x <= 4.8 && rightCD === 0) {
          mask |= ACTION_RIGHT_FLIP;
          rightCD = Math.min(4, p.rightCD);
        }
      }

      // Steering
      if (b.z > p.saveZ && b.vz > p.saveMinVz) {
        // Aim to hit center pad (0, 9.0) or boosted left flipper (-1.9)
        let target;
        if (p.saveMode === 0) {
          target = b.x < 0 ? p.saveTargetX : -p.saveTargetX;
        } else if (p.saveMode === 1) {
          target = sim.pads[2].cooldown < 0.35 ? 0 : (b.x <= 0.5 ? -2.0 : 2.0);
        } else {
          target = b.x < 1.5 ? -2.0 : 2.0;
        }
        const predX = b.x + b.vx * p.saveLeadT;
        if (predX < target - p.deadzone) mask |= ACTION_RIGHT_STEER;
        else if (predX > target + p.deadzone) mask |= ACTION_LEFT_STEER;
      } else {
        const phase = (t < p.phaseTick && sim.combo < p.phaseCombo) ? 0 : 1;
        let targetX = chooseTargetV2(sim, p, phase);
        const oscAmp = phase === 0 ? p.oscAmp : p.oscAmp2;
        const oscFreq = phase === 0 ? p.oscFreq : p.oscFreq2;
        if (oscAmp > 0) targetX += Math.sin(t * oscFreq + p.oscPhase) * oscAmp;
        const leadT = phase === 0 ? p.leadT : p.leadT2;
        const predX = b.x + b.vx * leadT;
        if (predX < targetX - p.deadzone) mask |= ACTION_RIGHT_STEER;
        else if (predX > targetX + p.deadzone) mask |= ACTION_LEFT_STEER;
      }
    }

    sim.step(mask);
    actions[n++] = mask;
  }
  return { actions: Array.from(actions.subarray(0, n)), summary: sim.getSummary() };
}

function randomParamsV2(rng) {
  return {
    phaseTick: 1200 + Math.floor(rng() * 7200),
    phaseCombo: 10 + Math.floor(rng() * 45),
    flipZ: 7.5 + rng() * 5.2,
    flipZ2: 7.5 + rng() * 5.2,
    flipMinVz: -6 + rng() * 10,
    leftMinX: -4.8 - rng() * 0.4,
    leftMaxX: 0.2 + rng() * 2.2,
    rightMinX: -0.2 - rng() * 2.2,
    rightMaxX: 4.8 + rng() * 0.4,
    leftCD: 2 + Math.floor(rng() * 14),
    rightCD: 2 + Math.floor(rng() * 16),
    saveFlipZ: 10.2 + rng() * 2.2,
    saveZ: 6.5 + rng() * 5.0,
    saveMinVz: -1 + rng() * 5,
    saveMode: Math.floor(rng() * 3),
    saveTargetX: (rng() - 0.5) * 6.0,
    saveLeadT: 0.05 + rng() * 0.35,
    leadT: 0.04 + rng() * 0.45,
    leadT2: 0.04 + rng() * 0.45,
    deadzone: 0.08 + rng() * 0.75,
    padMinZ: -2 + rng() * 7,
    padWeight: rng() * 22,
    padWeight2: rng() * 26,
    bumperWeight: rng() * 40,
    bumperWeight2: rng() * 30,
    solidWeight: rng() * 20,
    solidWeight2: rng() * 14,
    fragileWeight: rng() * 10,
    fragileWeight2: rng() * 14,
    sideBias: (rng() - 0.5) * 4,
    sideBias2: (rng() - 0.5) * 4,
    onlyAhead: rng() > 0.35,
    onlyAhead2: rng() > 0.45,
    defaultTargetX: (rng() - 0.5) * 14,
    defaultTargetX2: (rng() - 0.5) * 14,
    oscAmp: rng() < 0.55 ? rng() * 5.5 : 0,
    oscAmp2: rng() < 0.45 ? rng() * 5.5 : 0,
    oscFreq: 0.008 + rng() * 0.09,
    oscFreq2: 0.008 + rng() * 0.09,
    oscPhase: rng() * Math.PI * 2,
  };
}

function mutateParamsV2(base, rng, scale) {
  const j = (v, s, lo, hi) => Math.max(lo, Math.min(hi, v + (rng() - 0.5) * 2 * s * scale));
  return {
    phaseTick: Math.max(0, Math.min(10800, Math.round(base.phaseTick + (rng() - 0.5) * 2000 * scale))),
    phaseCombo: Math.max(1, Math.min(60, Math.round(base.phaseCombo + (rng() - 0.5) * 14 * scale))),
    flipZ: j(base.flipZ, 1.5, 5.5, 13.5),
    flipZ2: j(base.flipZ2, 1.5, 5.5, 13.5),
    flipMinVz: j(base.flipMinVz, 3.0, -10, 12),
    leftMinX: j(base.leftMinX, 0.4, -6.0, -3.0),
    leftMaxX: j(base.leftMaxX, 0.6, -0.5, 3.5),
    rightMinX: j(base.rightMinX, 0.6, -3.5, 0.5),
    rightMaxX: j(base.rightMaxX, 0.4, 3.0, 6.0),
    leftCD: Math.max(1, Math.min(28, Math.round(base.leftCD + (rng() - 0.5) * 6 * scale))),
    rightCD: Math.max(1, Math.min(28, Math.round(base.rightCD + (rng() - 0.5) * 6 * scale))),
    saveFlipZ: j(base.saveFlipZ, 0.8, 9.0, 13.2),
    saveZ: j(base.saveZ, 1.5, 4.5, 13.0),
    saveMinVz: j(base.saveMinVz, 2.0, -4, 8),
    saveMode: rng() < 0.1 * scale ? Math.floor(rng() * 3) : base.saveMode,
    saveTargetX: j(base.saveTargetX, 1.8, -6, 6),
    saveLeadT: j(base.saveLeadT, 0.1, 0.0, 0.6),
    leadT: j(base.leadT, 0.12, 0.0, 0.7),
    leadT2: j(base.leadT2, 0.12, 0.0, 0.7),
    deadzone: j(base.deadzone, 0.2, 0.01, 1.4),
    padMinZ: j(base.padMinZ, 2.0, -6, 9),
    padWeight: j(base.padWeight, 6.0, 0, 45),
    padWeight2: j(base.padWeight2, 6.0, 0, 45),
    bumperWeight: j(base.bumperWeight, 10.0, 0, 60),
    bumperWeight2: j(base.bumperWeight2, 10.0, 0, 60),
    solidWeight: j(base.solidWeight, 6.0, 0, 35),
    solidWeight2: j(base.solidWeight2, 6.0, 0, 35),
    fragileWeight: j(base.fragileWeight, 4.0, 0, 25),
    fragileWeight2: j(base.fragileWeight2, 4.0, 0, 25),
    sideBias: j(base.sideBias, 1.2, -5, 5),
    sideBias2: j(base.sideBias2, 1.2, -5, 5),
    onlyAhead: rng() < 0.1 ? !base.onlyAhead : base.onlyAhead,
    onlyAhead2: rng() < 0.1 ? !base.onlyAhead2 : base.onlyAhead2,
    defaultTargetX: j(base.defaultTargetX, 3.0, -10, 10),
    defaultTargetX2: j(base.defaultTargetX2, 3.0, -10, 10),
    oscAmp: rng() < 0.12 ? (rng() < 0.35 ? 0 : rng() * 5.5) : j(base.oscAmp, 1.3, 0, 7.5),
    oscAmp2: rng() < 0.12 ? (rng() < 0.35 ? 0 : rng() * 5.5) : j(base.oscAmp2, 1.3, 0, 7.5),
    oscFreq: j(base.oscFreq, 0.02, 0.004, 0.18),
    oscFreq2: j(base.oscFreq2, 0.02, 0.004, 0.18),
    oscPhase: j(base.oscPhase, 0.8, 0, Math.PI * 2),
  };
}

function workerTask(data) {
  const { mode, seed, workerId, count, elites, baseActions, iters } = data;
  const rng = makeRng(`v2:${mode}:${seed}:${workerId}:${data.round || 0}`);

  if (mode === "stage1_rand") {
    const top = [];
    for (let i = 0; i < count; i++) {
      const p = randomParamsV2(rng);
      const r = runPolicyV2(seed, p);
      const rv = rankValue(r.summary);
      if (top.length < 12 || rv > top[top.length - 1].rv) {
        top.push({ rv, score: r.summary.score, summary: r.summary, params: p });
        top.sort((a, b) => b.rv - a.rv);
        if (top.length > 12) top.length = 12;
      }
    }
    return { top };
  }

  if (mode === "stage1_refine") {
    const top = [];
    for (let i = 0; i < count; i++) {
      const parent = elites[Math.floor(rng() * Math.min(elites.length, 16))].params;
      const scale = Math.max(0.08, data.scale * (0.4 + 0.8 * rng()));
      const p = mutateParamsV2(parent, rng, scale);
      const r = runPolicyV2(seed, p);
      const rv = rankValue(r.summary);
      if (top.length < 8 || rv > top[top.length - 1].rv) {
        top.push({ rv, score: r.summary.score, summary: r.summary, params: p });
        top.sort((a, b) => b.rv - a.rv);
        if (top.length > 8) top.length = 8;
      }
    }
    return { top };
  }

  if (mode === "stage2_batch") {
    let bestActions = baseActions.slice();
    let bestSum = replayActions(seed, bestActions).summary;
    let bestRV = rankValue(bestSum);
    let improved = false;

    for (let i = 0; i < iters; i++) {
      const cand = bestActions.slice();
      const len = cand.length;
      if (len < 60) break;
      const op = rng();
      const numEdits = rng() < 0.7 ? 1 : 2;
      for (let e = 0; e < numEdits; e++) {
        if (op < 0.55) {
          // Steer chunk override
          const start = Math.floor(rng() * Math.max(1, len - 40));
          const width = 4 + Math.floor(Math.pow(rng(), 1.8) * 200);
          const m2 = rng();
          const sb = rng() < 0.5 ? ACTION_LEFT_STEER : ACTION_RIGHT_STEER;
          for (let k = start; k < Math.min(len, start + width); k++) {
            const flips = cand[k] & (ACTION_LEFT_FLIP | ACTION_RIGHT_FLIP);
            if (m2 < 0.45) cand[k] = flips | sb;
            else if (m2 < 0.72) cand[k] = flips;
            else {
              const s = cand[k] & (ACTION_LEFT_STEER | ACTION_RIGHT_STEER);
              cand[k] = flips | (s === ACTION_LEFT_STEER ? ACTION_RIGHT_STEER : s === ACTION_RIGHT_STEER ? ACTION_LEFT_STEER : sb);
            }
          }
        } else if (op < 0.80) {
          // Flipper pulse insert/remove/shift
          const start = Math.floor(rng() * Math.max(1, len - 20));
          const bit = rng() < 0.65 ? ACTION_LEFT_FLIP : ACTION_RIGHT_FLIP;
          const m2 = rng();
          if (m2 < 0.5) {
            cand[start] ^= bit;
          } else {
            const width = 2 + Math.floor(rng() * 14);
            const val = rng() < 0.5 ? bit : 0;
            for (let k = start; k < Math.min(len, start + width); k++) {
              cand[k] = (cand[k] & ~bit) | val;
            }
          }
        } else {
          // Early-window targeted tweak (first 40% of run where combo/multiplier is built!)
          const maxStart = Math.floor(len * 0.45);
          const start = Math.floor(rng() * Math.max(1, maxStart));
          const width = 6 + Math.floor(rng() * 90);
          const sb = rng() < 0.5 ? ACTION_LEFT_STEER : ACTION_RIGHT_STEER;
          for (let k = start; k < Math.min(len, start + width); k++) {
            cand[k] = (cand[k] & (ACTION_LEFT_FLIP | ACTION_RIGHT_FLIP)) | sb;
          }
        }
      }
      const r = replayActions(seed, cand);
      const rv = rankValue(r.summary);
      if (rv > bestRV) {
        bestRV = rv;
        bestSum = r.summary;
        bestActions = cand;
        improved = true;
      }
    }
    return { improved, rv: bestRV, summary: bestSum, actions: bestActions };
  }

  return null;
}

if (!isMainThread) {
  parentPort.postMessage(workerTask(workerData));
} else {
  const numWorkers = Number(process.argv[2] || 24);
  const outDir = process.argv[3] || "/dev/shm/kaiju_pinball_v2_work/out";
  const stage1RandPerWorker = Number(process.argv[4] || 400);
  const stage1RefPerWorker = Number(process.argv[5] || 300);
  const stage2Rounds = Number(process.argv[6] || 18);
  const stage2ItersPerWorker = Number(process.argv[7] || 120);
  mkdirSync(outDir, { recursive: true });

  const runParallel = (tasks) =>
    Promise.all(
      tasks.map(
        (t) =>
          new Promise((resolve, reject) => {
            const w = new Worker(new URL(import.meta.url), { workerData: t });
            w.on("message", resolve);
            w.on("error", reject);
            w.on("exit", (code) => {
              if (code !== 0) reject(new Error(`Worker exited ${code}`));
            });
          })
      )
    );

  function buildReplay(seed, agentId, actions, extra = {}) {
    const r1 = replayActions(seed, actions);
    const r2 = replayActions(seed, actions);
    if (r1.determinism_hash !== r2.determinism_hash) {
      throw new Error(`Determinism mismatch for seed=${seed}`);
    }
    return {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: UPSTREAM_COMMIT,
      level_id: LEVEL_ID,
      rng_seed: seed,
      tick_rate_hz: TICK_RATE_HZ,
      actions,
      final_score: r1.summary.score,
      frames_or_moves: r1.summary.ticks,
      metric_label: "score",
      higher_is_better: true,
      determinism_hash: r1.determinism_hash,
      agent_id: agentId,
      verified_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
      verified_double_run: true,
      extra: {
        policy: "tas_v2",
        upstream_repo: UPSTREAM_REPO,
        ...r1.summary,
        actions_sha256: r1.actions_sha256,
        ...extra,
      },
    };
  }

  for (const seed of [42, 99]) {
    const t0 = performance.now();
    console.log(`\n=== SEED ${seed} | workers=${numWorkers} ===`);

    // Stage 1a: random exploration
    const r1 = await runParallel(
      Array.from({ length: numWorkers }, (_, i) => ({
        mode: "stage1_rand",
        seed,
        workerId: i,
        count: stage1RandPerWorker,
      }))
    );
    let elites = r1.flatMap((x) => x.top).sort((a, b) => b.rv - a.rv).slice(0, 48);
    let totalEvals = numWorkers * stage1RandPerWorker;
    console.log(
      `[S1a] evals=${totalEvals} best=${elites[0].score} (${elites[0].summary.blocks_destroyed}/${elites[0].summary.total_blocks}, lost=${elites[0].summary.balls_lost}, combo=${elites[0].summary.max_combo}, mult=${elites[0].summary.best_multiplier}x, chain=${elites[0].summary.best_chain}, bumper=${elites[0].summary.bumper_hits}, pad=${elites[0].summary.pad_hits})`
    );

    // Stage 1b: 3 rounds of elitist refinement
    for (let round = 0; round < 3; round++) {
      const scale = [0.85, 0.45, 0.2][round];
      const rr = await runParallel(
        Array.from({ length: numWorkers }, (_, i) => ({
          mode: "stage1_refine",
          seed,
          workerId: i,
          round,
          scale,
          count: stage1RefPerWorker,
          elites: elites.slice(0, 24).map((e) => ({ params: e.params })),
        }))
      );
      totalEvals += numWorkers * stage1RefPerWorker;
      const merged = elites.concat(rr.flatMap((x) => x.top));
      merged.sort((a, b) => b.rv - a.rv);
      elites = merged.slice(0, 48);
      console.log(
        `[S1b r${round + 1}] evals=${totalEvals} best=${elites[0].score} (${elites[0].summary.blocks_destroyed}/${elites[0].summary.total_blocks}, lost=${elites[0].summary.balls_lost}, combo=${elites[0].summary.max_combo}, mult=${elites[0].summary.best_multiplier}x, chain=${elites[0].summary.best_chain}, bumper=${elites[0].summary.bumper_hits}, pad=${elites[0].summary.pad_hits})`
      );
    }

    // Seed Stage 2 from top 4 distinct elites (parallel hill climb)
    const startCands = elites.slice(0, 4).map((e) => {
      const run = runPolicyV2(seed, e.params);
      return { rv: rankValue(run.summary), summary: run.summary, actions: run.actions, params: e.params };
    });
    startCands.sort((a, b) => b.rv - a.rv);
    let champion = startCands[0];

    for (let round = 0; round < stage2Rounds; round++) {
      const rs = await runParallel(
        Array.from({ length: numWorkers }, (_, i) => {
          const base = i < startCands.length && round < 4 ? startCands[i] : champion;
          return {
            mode: "stage2_batch",
            seed,
            workerId: i,
            round,
            baseActions: base.actions,
            iters: stage2ItersPerWorker,
          };
        })
      );
      totalEvals += numWorkers * stage2ItersPerWorker;
      for (const x of rs) {
        if (x.rv > champion.rv) {
          champion = { rv: x.rv, summary: x.summary, actions: x.actions, params: champion.params };
        }
      }
      if (round % 3 === 0 || round === stage2Rounds - 1) {
        const s = champion.summary;
        console.log(
          `[S2 r${round + 1}/${stage2Rounds}] evals=${totalEvals} best=${s.score} (${s.blocks_destroyed}/${s.total_blocks}, lost=${s.balls_lost}, combo=${s.max_combo}, mult=${s.best_multiplier}x, chain=${s.best_chain}, bumper=${s.bumper_hits}, pad=${s.pad_hits}, flip=${s.flipper_hits})`
        );
      }
    }

    const replay = buildReplay(seed, "tas_v2_multiphase_parallel_opt", champion.actions, {
      search_evals: totalEvals,
      best_params: champion.params,
      v1_score: seed === 42 ? 109423 : 120180,
      delta_vs_v1: champion.summary.score - (seed === 42 ? 109423 : 120180),
      ratio_vs_v1: Number((champion.summary.score / (seed === 42 ? 109423 : 120180)).toFixed(2)),
    });
    const outFile = `ext_js_kaiju_pinball_${LEVEL_ID}_s${seed}_tas_v2.json`;
    writeFileSync(join(outDir, outFile), JSON.stringify(replay));
    const dt = ((performance.now() - t0) / 1000).toFixed(1);
    console.log(`SAVED ${outFile} in ${dt}s | hash=${replay.determinism_hash} | score=${replay.final_score}`);
  }
}
