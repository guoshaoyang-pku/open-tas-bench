import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  UPSTREAM_REPO,
  COMMIT_SHA,
  TICK_RATE_HZ,
  buildReplayJson,
} from "./adapter.mjs";
import {
  runAutopilotBaseline,
  runTasBackflipSearch,
  runTasKickflipSearch,
} from "./solver.mjs";

const outDir = process.argv[2] || "/tmp/open-tas-build-roadster/runs";
fs.mkdirSync(outDir, { recursive: true });

const t0 = Date.now();
const results = [];

const jobs = [
  ["backflip", () => runAutopilotBaseline("backflip", "clean")],
  ["backflip", () => runAutopilotBaseline("backflip", "double")],
  ["backflip", () => runTasBackflipSearch()],
  ["kickflip", () => runAutopilotBaseline("kickflip", "clean")],
  ["kickflip", () => runAutopilotBaseline("kickflip", "double")],
  ["kickflip", () => runTasKickflipSearch()],
];

for (const [levelId, fn] of jobs) {
  const s0 = Date.now();
  const res = fn();
  const elapsedMs = Date.now() - s0;
  const replay = buildReplayJson({
    levelId,
    agentId: res.agentId,
    rngSeed: 0,
    run: res.run,
    notes: res.notes,
  });
  const filename = `${GAME_ID}_${levelId}_${res.agentId}_seed0.json`;
  const outPath = path.join(outDir, filename);
  fs.writeFileSync(outPath, JSON.stringify(replay, null, 2) + "\n", "utf8");

  const st = replay.extra;
  results.push({
    filename,
    level_id: levelId,
    agent_id: res.agentId,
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
    evaluated_rollouts: res.evaluated ?? 1,
    elapsed_ms: elapsedMs,
    params: res.params,
  });
  console.log(
    `[OK] ${levelId} / ${res.agentId}: score=${replay.final_score} (${st.trickName}, ${st.grade}, goal=${st.goalMet}) ticks=${replay.frames_or_moves} air=${st.airTimeS}s h=${st.maxHeightM}m gas=${st.gasLeft} impact=${st.impactSpeed} err=${st.angleErrorDeg}° [${elapsedMs}ms]`
  );
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  tick_rate_hz: TICK_RATE_HZ,
  total_elapsed_ms: Date.now() - t0,
  verified_at: new Date().toISOString(),
  results,
};
fs.writeFileSync(
  path.join(path.dirname(outDir), "adapter/summary.json"),
  JSON.stringify(summary, null, 2) + "\n",
  "utf8"
);
console.log(`DONE in ${summary.total_elapsed_ms}ms`);
