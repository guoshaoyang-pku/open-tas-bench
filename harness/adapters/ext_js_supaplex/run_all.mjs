import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildReplayJson, GAME_ID, verifyDoubleRun } from "./adapter.mjs";
import { solveAStar, solveBaselineGreedy } from "./solver.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RUNS_DIR = path.resolve(__dirname, "../../../submissions/runs");
fs.mkdirSync(RUNS_DIR, { recursive: true });

// 3 representative levels covering TSP routing, portal shortcuts, and dynamic explosion timing
const TARGET_LEVELS = [0, 5, 6];

const summary = {
  game_id: GAME_ID,
  commit_sha: "d8ddeb630ecc",
  generated_at: new Date().toISOString(),
  tick_rate_hz: 20,
  action_space: ["U", "D", "L", "R", "N"],
  note: "Upstream core implements 4-way movement and wait (no snap action).",
  levels: [],
};

for (const idx of TARGET_LEVELS) {
  const baseSol = solveBaselineGreedy(idx, 200);
  const baseVer = verifyDoubleRun(idx, baseSol.actions);
  if (!baseVer.match) throw new Error(`Baseline double-run mismatch on level ${idx}`);

  const baseDoc = buildReplayJson(
    baseVer.run1,
    "baseline_greedy",
    baseVer.match,
    "Static 4-dir BFS toward nearest infotron then base (ignores portals and dynamic hazards).",
  );
  const baseFile = `${GAME_ID}_${baseVer.run1.level_id}_baseline_greedy.json`;
  fs.writeFileSync(path.join(RUNS_DIR, baseFile), JSON.stringify(baseDoc, null, 2) + "\n");

  const t0 = Date.now();
  const tasSol = solveAStar(idx, { weight: 1.0, maxNodes: 200000, maxTicks: 300 });
  const tasMs = Date.now() - t0;
  if (!tasSol.cleared) throw new Error(`TAS A* failed to clear level ${idx}`);
  const tasVer = verifyDoubleRun(idx, tasSol.actions);
  if (!tasVer.match) throw new Error(`TAS double-run mismatch on level ${idx}`);

  const tasDoc = buildReplayJson(
    tasVer.run1,
    "tas_astar_optimal",
    tasVer.match,
    `Exact A* (weight=${tasSol.weight}, admissible portal-aware TSP heuristic, expanded=${tasSol.expanded}, solve_ms=${tasMs}).`,
  );
  const tasFile = `${GAME_ID}_${tasVer.run1.level_id}_tas_astar_optimal.json`;
  fs.writeFileSync(path.join(RUNS_DIR, tasFile), JSON.stringify(tasDoc, null, 2) + "\n");

  const tickDelta = tasVer.run1.ticks - baseVer.run1.ticks;
  const entry = {
    level_index: idx,
    level_id: tasVer.run1.level_id,
    level_name: tasVer.run1.level_name,
    baseline: {
      file: `submissions/runs/${baseFile}`,
      cleared: baseVer.run1.cleared,
      deaths: baseVer.run1.deaths,
      infotrons: `${baseVer.run1.infotrons_collected}/${baseVer.run1.infotrons_total}`,
      ticks: baseVer.run1.ticks,
      game_score: baseVer.run1.game_score,
      verified_double_run: baseVer.match,
      determinism_hash: baseVer.run1.determinism_hash,
      actions_sha256: baseVer.run1.actions_sha256,
    },
    tas: {
      file: `submissions/runs/${tasFile}`,
      cleared: tasVer.run1.cleared,
      deaths: tasVer.run1.deaths,
      infotrons: `${tasVer.run1.infotrons_collected}/${tasVer.run1.infotrons_total}`,
      ticks: tasVer.run1.ticks,
      game_score: tasVer.run1.game_score,
      expanded_nodes: tasSol.expanded,
      solve_ms: tasMs,
      verified_double_run: tasVer.match,
      determinism_hash: tasVer.run1.determinism_hash,
      actions_sha256: tasVer.run1.actions_sha256,
    },
    delta: {
      ticks: baseVer.run1.cleared ? tickDelta : null,
      pct: baseVer.run1.cleared ? Number(((tickDelta / baseVer.run1.ticks) * 100).toFixed(1)) : null,
      cleared_gain: tasVer.run1.cleared && !baseVer.run1.cleared,
      deaths_avoided: baseVer.run1.deaths - tasVer.run1.deaths,
    },
  };
  summary.levels.push(entry);
  console.log(JSON.stringify(entry));
}

fs.writeFileSync(path.join(__dirname, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
