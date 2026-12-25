import fs from "node:fs";
import path from "node:path";
import { runSimulation, buildReplayJson } from "./adapter.mjs";
import { TUNING, TAU, DEG, GRAVITY, offFullTurn } from "./roadster_engine.mjs";

function makeKfPolicy(cfg) {
  let phase = "approach", liftLeft = cfg.liftTicks, burning = false, spun = false, airT = 0;
  return (car) => {
    const out = { throttle: 0, brake: 0, thrust: false, spin: 0 };
    if (car.mode === "grounded") {
      if (phase === "air") { phase = "done"; return out; }
      if (car.speed < cfg.targetSpeed) out.throttle = 1;
      if (car.position.x >= cfg.liftX) phase = "lift";
      if (phase === "lift") { out.thrust = true; liftLeft--; }
      return out;
    }
    airT++;
    if (phase === "lift" && liftLeft > 0) { out.thrust = true; liftLeft--; } else phase = "air";
    if (airT >= cfg.spinDelay && !spun) {
      const rem = -TAU * cfg.turns - car.trickRoll;
      if (Math.abs(rem) < cfg.stopRad) spun = true;
      else out.spin = -1;
    }
    const errUp = offFullTurn(car.roll);
    const fall = -car.velocity.y;
    if (errUp <= cfg.thrustWinDeg * DEG && fall > 0 && car.gas > 0) {
      const avail = TUNING.thrustAccel * Math.cos(errUp) - GRAVITY;
      if (avail > 0) {
        const needed = (fall * fall - cfg.vt * cfg.vt) / (2 * Math.max(car.heightAboveGround, 0.05));
        burning = needed > avail * (burning ? cfg.burnOff : cfg.burnOn);
        out.thrust = out.thrust || burning;
      }
    } else burning = false;
    return out;
  };
}

let best = { s: -1 };
let evals = 0;
for (const liftTicks of [295, 300, 305, 310, 315, 320]) {
  for (const spinDelay of [185, 200, 210, 220, 230]) {
    for (const burnOn of [0.40, 0.50, 0.60, 0.72]) {
      for (const burnOff of [0.10, 0.25]) {
        for (const vt of [2.5, 3.2, 3.7]) {
          for (const stopRad of [0.24, 0.30, 0.36]) {
            const cfg = { turns: 4, targetSpeed: 10, liftX: -42, liftTicks, spinDelay, stopRad, thrustWinDeg: 25, vt, burnOn, burnOff };
            evals++;
            const r = runSimulation("kickflip", makeKfPolicy(cfg), 240 * 25);
            if (r.land && r.land.goalMet && r.finalScore > best.s) best = { s: r.finalScore, r, cfg };
          }
        }
      }
    }
  }
}
console.log("evals=", evals, "BEST:", best.s, best.r?.stats?.trickName, best.r?.stats?.grade, "air=", best.r?.stats?.airTimeS, "h=", best.r?.stats?.maxHeightM, "gas=", best.r?.stats?.gasLeft, "impact=", best.r?.stats?.impactSpeed, "err=", best.r?.stats?.angleErrorDeg, best.cfg);

// If better than current summary kickflip tas_trajectory_search, update replay & summary!
const sumPath = "/tmp/open-tas-build-roadster/adapter/summary.json";
const sum = JSON.parse(fs.readFileSync(sumPath, "utf8"));
const oldIdx = sum.results.findIndex(x => x.level_id === "kickflip" && x.agent_id === "tas_trajectory_search");
if (oldIdx >= 0 && best.s > sum.results[oldIdx].final_score) {
  const replay = buildReplayJson({
    levelId: "kickflip",
    agentId: "tas_trajectory_search",
    rngSeed: 0,
    run: best.r,
    notes: `Deterministic 4× kickflip trajectory & 240 Hz landing-burn search (${evals} rollouts). liftTicks=${best.cfg.liftTicks}, spinDelay=${best.cfg.spinDelay}, vt=${best.cfg.vt}, burnOn=${best.cfg.burnOn}.`,
  });
  const fn = "ext_js_roadster_kickflip_tas_trajectory_search_seed0.json";
  fs.writeFileSync(path.join("/tmp/open-tas-build-roadster/runs", fn), JSON.stringify(replay, null, 2) + "\n", "utf8");
  const st = replay.extra;
  sum.results[oldIdx] = {
    filename: fn,
    level_id: "kickflip",
    agent_id: "tas_trajectory_search",
    final_score: replay.final_score,
    ticks: replay.frames_or_moves,
    time_s: st.timeS,
    trick_name: st.trickName,
    grade: st.grade,
    goal_met: st.goalMet,
    crashes: st.crashes,
    angle_error_deg: st.angleErrorDeg,
    impact_speed: st.impactSpeed,
    air_time_s: st.airTimeS,
    max_height_m: st.maxHeightM,
    distance_m: st.distanceM,
    gas_left: st.gasLeft,
    top_speed_mps: st.topSpeedMps,
    score_breakdown: st.scoreBreakdown,
    determinism_hash: replay.determinism_hash,
    actions_sha256: st.actions_sha256,
    verified_double_run: replay.verified_double_run,
    evaluated_rollouts: evals,
    params: best.cfg,
  };
  fs.writeFileSync(sumPath, JSON.stringify(sum, null, 2) + "\n", "utf8");
  console.log("UPDATED kickflip TAS replay to score", replay.final_score);
}
