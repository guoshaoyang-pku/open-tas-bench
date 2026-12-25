import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  UPSTREAM_REPO,
  UPSTREAM_SHA,
  UPSTREAM_LICENSE,
  DEFAULT_GAME_PATH,
  loadGameModule,
  withDeterministicShims,
  encodeAction,
  doubleRunVerify,
} from "./adapter.mjs";

const RUNS_DIR = "/tmp/open-tas-bench/submissions/runs";
const OUT_DIR = "/tmp/open-tas-bench/harness/adapters/ext_js_apollo_docking";
const VERIFIED_AT = new Date().toISOString();
const MAX_TICKS = 1200;

function wrapDist(from, to, width = 800) {
  let d = (to - from) % width;
  if (d > width / 2) d -= width;
  if (d < -width / 2) d += width;
  return d;
}

// Baseline: simple closed-loop PD pilot using only live state observations.
// Climbs above the CSM docking zone while aligned off-center, then descends cleanly into the port.
function buildBaselinePd(gameMod, seed) {
  const { TARGET_FPS, CSM_SPEED, createLM, createCSM, checkDockingCollision } = gameMod;
  const dt = 1 / TARGET_FPS;

  return withDeterministicShims(seed, ({ setTick }) => {
    setTick(0, TARGET_FPS);
    const lm = createLM({ fuel: 100, rcsScale: 1 });
    const csm = createCSM({ speed: CSM_SPEED });
    const actions = [];

    for (let t = 1; t <= MAX_TICKS; t++) {
      setTick(t, TARGET_FPS);
      const keys = { ArrowUp: false, ArrowDown: false, ArrowLeft: false, ArrowRight: false };

      const dx = wrapDist(lm.x, csm.x, 800);
      const aligned = Math.abs(dx) < 20;
      const targetY = aligned && lm.y < 75 ? 85 : 52;
      const errY = lm.y - targetY;
      const desiredVy = -Math.max(-2.6, Math.min(2.6, errY * 0.045));

      if (lm.vy > desiredVy + 0.04) keys.ArrowUp = true;
      else if (lm.vy < desiredVy - 0.14) keys.ArrowDown = true;

      // Keep clear laterally until safely above the CSM body
      const targetDx = lm.y > 70 ? -65 : 0;
      const errX = dx - targetDx;
      const desiredVx = csm.speed + Math.max(-2.2, Math.min(2.2, errX * 0.035));
      if (lm.vx < desiredVx - 0.04) keys.ArrowRight = true;
      else if (lm.vx > desiredVx + 0.04) keys.ArrowLeft = true;

      actions.push(encodeAction(keys));
      const status = lm.update(keys, "playing", {}, dt);
      csm.update(dt);
      if (status !== "flying" && status !== "landed") break;
      const col = checkDockingCollision(lm, csm, null);
      if (col.type !== "none") break;
    }
    return actions;
  });
}

function evalScheduleFast(gameMod, csm0, uArr, rArr, lArr, dArr, maxT) {
  const {
    GRAVITY, MAIN_THRUST, RCS_THRUST, FUEL_MAIN_COST, FUEL_RCS_COST,
    TARGET_FPS, CANVAS_WIDTH, GROUND_Y, CSM_SPEED, CSM_ORBIT_Y,
    DOCKING_VEL_THRESHOLD_X, DOCKING_VEL_THRESHOLD_Y,
    CRASH_VEL_THRESHOLD, FUEL_DEPLETION_ALTITUDE_THRESHOLD, LANDING_FRICTION,
  } = gameMod;
  const dt = 1 / TARGET_FPS;
  const gdt = GRAVITY * dt;
  const udt = MAIN_THRUST * dt;
  const rdt = RCS_THRUST * dt;
  const fU = FUEL_MAIN_COST * dt;
  const fR = FUEL_RCS_COST * dt;

  let x = CANVAS_WIDTH / 2;
  let y = GROUND_Y - 30;
  let vx = 0;
  let vy = 0;
  let fuel = 100;
  let cx = csm0;

  for (let t = 0; t < maxT; t++) {
    vy += gdt;
    if (fuel > 0) {
      if (uArr[t]) { vy -= udt; fuel -= fU; }
      if (dArr[t]) { vy += rdt; fuel -= fR; }
      if (lArr[t]) { vx -= rdt; fuel -= fR; }
      if (rArr[t]) { vx += rdt; fuel -= fR; }
    }
    if (fuel < 0) fuel = 0;

    x += vx;
    y += vy;
    if (x < 0) x += CANVAS_WIDTH;
    else if (x > CANVAS_WIDTH) x -= CANVAS_WIDTH;

    cx += CSM_SPEED;
    if (cx < 0) cx += CANVAS_WIDTH;
    else if (cx > CANVAS_WIDTH) cx -= CANVAS_WIDTH;

    if (y + 15 >= GROUND_Y) {
      if (vy > CRASH_VEL_THRESHOLD) return { ok: false, reason: "crashed", t: t + 1 };
      y = GROUND_Y - 15;
      vy = 0;
      vx *= LANDING_FRICTION;
      continue;
    }
    if (fuel <= 0 && GROUND_Y - (y + 15) > FUEL_DEPLETION_ALTITUDE_THRESHOLD) {
      return { ok: false, reason: "fuel_depleted", t: t + 1 };
    }

    const lmLeft = x - 15, lmRight = x + 15, lmTop = y - 15, lmBottom = y + 15;
    const inDock = lmRight > cx - 15 && lmLeft < cx + 15 && lmBottom > CSM_ORBIT_Y - 25 && lmTop < CSM_ORBIT_Y - 5;
    if (inDock) {
      const relVx = Math.abs(vx - CSM_SPEED);
      const relVy = Math.abs(vy);
      if (relVx < DOCKING_VEL_THRESHOLD_X && relVy < DOCKING_VEL_THRESHOLD_Y) {
        return { ok: true, t: t + 1, fuel, relVx, relVy, x, y, cx, vx, vy, impact: Math.hypot(relVx, relVy) };
      }
      return { ok: false, reason: "vel", t: t + 1, relVx, relVy };
    }
    const genCol = lmRight > cx - 20 && lmLeft < cx + 25 && lmBottom > CSM_ORBIT_Y - 10 && lmTop < CSM_ORBIT_Y + 10;
    if (genCol) return { ok: false, reason: "angle", t: t + 1 };
  }
  return { ok: false, reason: "timeout", t: maxT };
}

function buildActionsFromArrays(uArr, rArr, lArr, dArr, len) {
  const out = new Array(len);
  for (let i = 0; i < len; i++) {
    let s = "";
    if (uArr[i]) s += "U";
    if (dArr[i]) s += "D";
    if (lArr[i]) s += "L";
    if (rArr[i]) s += "R";
    out[i] = s.length > 0 ? s : "N";
  }
  return out;
}

function solveOptimalDock(gameMod, seed, maxAxisVel = null) {
  const tStart = process.hrtime.bigint();
  const { CSM_SPEED } = gameMod;
  const csm0 = withDeterministicShims(seed, ({ setTick }) => {
    setTick(0, 60);
    return gameMod.createCSM({ speed: CSM_SPEED }).x;
  });

  const softMode = maxAxisVel !== null;
  const better = (a, b) => {
    if (!a || !a.ok) return false;
    if (!b || !b.ok) return true;
    const aSoft = !softMode || (a.relVx <= maxAxisVel && a.relVy <= maxAxisVel);
    const bSoft = !softMode || (b.relVx <= maxAxisVel && b.relVy <= maxAxisVel);
    if (aSoft !== bSoft) return aSoft;
    if (Math.abs(a.fuel - b.fuel) > 1e-6) return a.fuel > b.fuel;
    if (Math.abs(a.impact - b.impact) > 1e-6) return a.impact < b.impact;
    return a.t < b.t;
  };

  let best = null;
  let bestSpec = null;
  let evals = 0;
  const len = 240;

  const netOptions = softMode ? [8, 9, 10] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24];
  const t1Step = softMode ? 4 : 16;
  const t2Step = softMode ? 2 : 4;

  for (let nU = 53; nU <= 57; nU++) {
    for (const dir of ["R", "L"]) {
      for (let n1 = 0; n1 <= 42; n1++) {
        for (const netR of netOptions) {
          const n2 = dir === "R" ? n1 - netR : n1 + netR;
          if (n2 < 0) continue;
          const t1Max = softMode ? 40 : 0;
          for (let t1 = 0; t1 <= t1Max; t1 += t1Step) {
            for (let t2 = t1 + n1; t2 <= 185 - n2; t2 += t2Step) {
              let x = 400, y = 520, vx = 0, vy = 0, fuel = 100, cx = csm0;
              evals++;
              for (let t = 0; t < 220; t++) {
                vy += 0.05;
                if (t < nU) { vy -= 0.15; fuel -= 0.2; }
                if (t >= t1 && t < t1 + n1) { vx += dir === "R" ? 0.08 : -0.08; fuel -= 0.05; }
                if (t >= t2 && t < t2 + n2) { vx += dir === "R" ? -0.08 : 0.08; fuel -= 0.05; }
                x += vx; y += vy;
                if (x < 0) x += 800; else if (x > 800) x -= 800;
                cx += 0.7; if (cx > 800) cx -= 800;

                if (x + 15 > cx - 15 && x - 15 < cx + 15 && y + 15 > 75 && y - 15 < 95) {
                  const relVx = Math.abs(vx - 0.7);
                  const relVy = Math.abs(vy);
                  if (relVx < 1.5 && relVy < 1.5) {
                    const cand = { ok: true, t: t + 1, fuel, relVx, relVy, impact: Math.hypot(relVx, relVy) };
                    if (better(cand, best)) {
                      best = cand;
                      bestSpec = { nU, dir, t1, n1, t2, n2 };
                    }
                  }
                  break;
                }
                if (x + 15 > cx - 20 && x - 15 < cx + 25 && y + 15 > 90 && y - 15 < 110) break;
              }
            }
          }
        }
      }
    }
  }

  if (!best || !bestSpec) {
    throw new Error(`No valid docking trajectory found for seed=${seed}, softMode=${softMode}`);
  }

  const uArr = new Uint8Array(len);
  const rArr = new Uint8Array(len);
  const lArr = new Uint8Array(len);
  const dArr = new Uint8Array(len);
  for (let i = 0; i < bestSpec.nU; i++) uArr[i] = 1;
  if (bestSpec.dir === "R") {
    for (let i = bestSpec.t1; i < bestSpec.t1 + bestSpec.n1 && i < len; i++) rArr[i] = 1;
    for (let i = bestSpec.t2; i < bestSpec.t2 + bestSpec.n2 && i < len; i++) lArr[i] = 1;
  } else {
    for (let i = bestSpec.t1; i < bestSpec.t1 + bestSpec.n1 && i < len; i++) lArr[i] = 1;
    for (let i = bestSpec.t2; i < bestSpec.t2 + bestSpec.n2 && i < len; i++) rArr[i] = 1;
  }

  best = evalScheduleFast(gameMod, csm0, uArr, rArr, lArr, dArr, len);

  // Tick-level TAS coordinate descent: shave every redundant active thruster bit
  let improved = true;
  let round = 0;
  while (improved && round < 10) {
    improved = false;
    round++;
    for (const arr of [uArr, rArr, lArr, dArr]) {
      for (let i = 0; i < best.t; i++) {
        if (!arr[i]) continue;
        arr[i] = 0;
        evals++;
        const cand = evalScheduleFast(gameMod, csm0, uArr, rArr, lArr, dArr, len);
        if (better(cand, best)) {
          best = cand;
          improved = true;
        } else {
          arr[i] = 1;
        }
      }
    }
  }

  const actions = buildActionsFromArrays(uArr, rArr, lArr, dArr, best.t);
  const searchSec = Number(process.hrtime.bigint() - tStart) / 1e9;
  return { actions, fastBest: best, spec: bestSpec, evals, searchSec: Number(searchSec.toFixed(4)), csm0 };
}

async function saveAndVerify(filename, levelId, agentId, seed, actions, extra = {}) {
  const { match, run1, run2 } = await doubleRunVerify(actions, seed);
  if (!match) {
    throw new Error(`Determinism mismatch for ${filename}: ${run1.determinism_hash} != ${run2.determinism_hash}`);
  }
  const usedActions = actions.slice(0, run1.ticks);
  const replay = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: UPSTREAM_SHA,
    level_id: levelId,
    rng_seed: seed,
    tick_rate_hz: run1.tick_rate_hz,
    actions: usedActions,
    final_score: run1.score,
    frames_or_moves: run1.ticks,
    metric_label: "fuel_remaining_pct",
    higher_is_better: true,
    determinism_hash: run1.determinism_hash,
    agent_id: agentId,
    verified_at: VERIFIED_AT,
    verified_double_run: true,
    notes: `outcome=${run1.outcome}, remaining_fuel=${run1.remaining_fuel}%, impact_velocity=${run1.impact_velocity}, rel_vx=${run1.rel_vx}, rel_vy=${run1.rel_vy}, score=${run1.score}, damage=${run1.damage}`,
    extra: {
      outcome: run1.outcome,
      docked: run1.docked,
      damage: run1.damage,
      ticks: run1.ticks,
      time_elapsed_ms: run1.time_elapsed_ms,
      remaining_fuel: run1.remaining_fuel,
      fuel_used: run1.fuel_used,
      rel_vx: run1.rel_vx,
      rel_vy: run1.rel_vy,
      impact_velocity: run1.impact_velocity,
      score: run1.score,
      initial_csm_x: run1.initial_csm_x,
      final_lm: run1.final_lm,
      final_csm_x: run1.final_csm_x,
      rng_calls: run1.rng_calls,
      actions_sha256: run1.actions_sha256,
      elapsed_sec: run1.elapsed_sec,
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
      ...extra,
    },
  };
  const outPath = path.join(RUNS_DIR, filename);
  fs.writeFileSync(outPath, JSON.stringify(replay, null, 2) + "\n", "utf8");
  return { filename, run: run1, match };
}

async function main() {
  const gameMod = await loadGameModule(DEFAULT_GAME_PATH);
  const summary = {
    game_id: GAME_ID,
    upstream_repo: UPSTREAM_REPO,
    commit_sha: UPSTREAM_SHA,
    upstream_license: UPSTREAM_LICENSE,
    verified_at: VERIFIED_AT,
    runs: {},
  };

  const noopActions = new Array(180).fill("N");
  summary.runs.baseline_noop_seed42 = (
    await saveAndVerify(
      "ext_js_apollo_docking_baseline_noop_seed42.json",
      "apollo_docking_soft_zero_dmg",
      "baseline_noop",
      42,
      noopActions,
      { policy_description: "All-noop baseline staying on the lunar pad for 180 ticks." }
    )
  ).run;

  for (const seed of [42, 99]) {
    const pdActions = buildBaselinePd(gameMod, seed);
    const pdRes = await saveAndVerify(
      `ext_js_apollo_docking_baseline_pd_seed${seed}.json`,
      "apollo_docking_soft_zero_dmg",
      "baseline_pd_pilot",
      seed,
      pdActions,
      { policy_description: "Closed-loop PD pilot climbing above the CSM body and descending into the docking port." }
    );
    summary.runs[`baseline_pd_seed${seed}`] = pdRes.run;

    const softOpt = solveOptimalDock(gameMod, seed, 0.15);
    const tasRes = await saveAndVerify(
      `ext_js_apollo_docking_tas_fuel_opt_seed${seed}.json`,
      "apollo_docking_soft_zero_dmg",
      "tas_pontryagin_fuel_opt",
      seed,
      softOpt.actions,
      {
        policy_description: "Pontryagin bang-coast-bang trajectory optimization + tick-level coordinate descent (soft zero-damage constraint: relVx,relVy <= 0.15).",
        search_evals: softOpt.evals,
        search_elapsed_sec: softOpt.searchSec,
        burn_spec: softOpt.spec,
        baseline_pd_ticks: pdRes.run.ticks,
        baseline_pd_fuel: pdRes.run.remaining_fuel,
        baseline_pd_score: pdRes.run.score,
        fuel_delta_vs_pd: Number((softOpt.fastBest.fuel - pdRes.run.remaining_fuel).toFixed(6)),
        tick_delta_vs_pd: softOpt.fastBest.t - pdRes.run.ticks,
      }
    );
    summary.runs[`tas_fuel_opt_seed${seed}`] = tasRes.run;

    const freeOpt = solveOptimalDock(gameMod, seed, null);
    summary.runs[`tas_unrestricted_maxfuel_ref_seed${seed}`] = {
      outcome: freeOpt.fastBest.ok ? "docking_success" : freeOpt.fastBest.reason,
      ticks: freeOpt.fastBest.t,
      remaining_fuel: Number(freeOpt.fastBest.fuel.toFixed(6)),
      rel_vx: Number(freeOpt.fastBest.relVx.toFixed(6)),
      rel_vy: Number(freeOpt.fastBest.relVy.toFixed(6)),
      impact_velocity: Number(freeOpt.fastBest.impact.toFixed(6)),
      search_evals: freeOpt.evals,
      burn_spec: freeOpt.spec,
    };

    console.log(
      `seed=${seed} | PD: ${pdRes.run.outcome} t=${pdRes.run.ticks} fuel=${pdRes.run.remaining_fuel} rel=(${pdRes.run.rel_vx},${pdRes.run.rel_vy}) impact=${pdRes.run.impact_velocity} score=${pdRes.run.score} | TAS(soft): ${tasRes.run.outcome} t=${tasRes.run.ticks} fuel=${tasRes.run.remaining_fuel} rel=(${tasRes.run.rel_vx},${tasRes.run.rel_vy}) impact=${tasRes.run.impact_velocity} score=${tasRes.run.score} | hash=${tasRes.run.determinism_hash}`
    );
    console.log(
      `  ref(free max-fuel): t=${freeOpt.fastBest.t} fuel=${freeOpt.fastBest.fuel.toFixed(4)} rel=(${freeOpt.fastBest.relVx.toFixed(4)},${freeOpt.fastBest.relVy.toFixed(4)}) impact=${freeOpt.fastBest.impact.toFixed(4)} evals=${softOpt.evals}/${freeOpt.evals}`
    );
  }

  fs.writeFileSync(path.join(OUT_DIR, "summary.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");
  console.log("WROTE summary.json");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
