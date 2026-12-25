import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  replayActions,
  getCanonicalBoardString,
} from "./engine/dead_end_engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const COMMIT_SHA = "bfb53a0d294fda94f32f255a8978122cfcbd11d1";
const GAME_ID = "ext_js_dead_end";
const AGENT_ID = "dead_end_tas_cpp_astar_v2";

function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function makeStateSha(levelId, s) {
  return sha256(JSON.stringify({
    levelId,
    ball: [s.ballY, s.ballX],
    exit: [s.exitY, s.exitX],
    stepsCount: s.stepsCount,
    pushesCount: s.pushesCount,
    bumpsCount: s.bumpsCount,
    solved: s.solved,
    board: getCanonicalBoardString(s),
  }));
}

const V2_CANDIDATES = [
  {
    key: "level_15",
    levelId: 15,
    tier: "hard",
    desc: "15x14 mixed arrow puzzle, 28 reg + 5 arrow stones",
    actions: "down,down,down,down,up,right,right,right,left,down,down,right,up,left,left,down,down,down,right,up,right,right,right,right,right,left,up,up,left,down,left,down,right,down,right,right,up,up,left,up,up,down,right,up,left,up,right,up,up,right".split(","),
    expanded: 4579113,
    states: 6370677,
    budgetExceeded: false,
    optimal: true,
    solveMs: 1940,
    v1Moves: 18,
    v1Solved: false,
    v1Expanded: 350000,
    v1SolveMs: 4485,
  },
  {
    key: "level_28",
    levelId: 28,
    tier: "expert",
    desc: "18x14 arrow-majority gauntlet, 17 reg + 21 arrow stones",
    actions: "right,right,right,down,right,right,up,up,right,right,up,right,right,down,right,down,right,right,up,up,right,up".split(","),
    expanded: 25000000,
    states: 28114171,
    budgetExceeded: true,
    optimal: false,
    solveMs: 15389,
    v1Moves: 22,
    v1Solved: false,
    v1Expanded: 350000,
    v1SolveMs: 5201,
  },
];

const outDir = process.argv[2] || path.resolve(__dirname, "../../../submissions/runs");
fs.mkdirSync(outDir, { recursive: true });

const results = [];

for (const c of V2_CANDIDATES) {
  const s1 = replayActions(c.levelId, c.actions);
  const s2 = replayActions(c.levelId, c.actions);

  const actionsSha = sha256(JSON.stringify(c.actions));
  const st1 = makeStateSha(c.levelId, s1);
  const st2 = makeStateSha(c.levelId, s2);
  const dh1 = sha256(`${GAME_ID}|${COMMIT_SHA}|${c.key}|${AGENT_ID}|${actionsSha}|${st1}`);
  const dh2 = sha256(`${GAME_ID}|${COMMIT_SHA}|${c.key}|${AGENT_ID}|${actionsSha}|${st2}`);

  if (st1 !== st2 || dh1 !== dh2) {
    throw new Error(`Double-run determinism mismatch on ${c.key}`);
  }

  const record = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: c.key,
    rng_seed: 0,
    tick_rate_hz: 60,
    actions: c.actions,
    final_score: s1.stepsCount,
    frames_or_moves: s1.stepsCount,
    metric_label: "Moves (minimum moves to reach exit, lower is better)",
    higher_is_better: false,
    determinism_hash: dh1,
    agent_id: AGENT_ID,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `Upstream DeadEnd level #${c.levelId} (${c.tier}: ${c.desc}); v2 C++ Zobrist-hashed bucketed A* (h=empty-maze BFS); ${s1.solved ? (c.optimal ? "exact optimal A* SOLVED" : "SOLVED") : "unsolved (budget exceeded at 25M expanded, cur_f=92)"}; ${c.solveMs}ms, ${c.expanded} expanded, ${c.states} states.`,
    extra: {
      upstream_level_id: c.levelId,
      tier: c.tier,
      solved: s1.solved,
      optimal: c.optimal && s1.solved,
      moves: s1.stepsCount,
      pushes: s1.pushesCount,
      bumps: s1.bumpsCount,
      expanded_nodes: c.expanded,
      unique_states: c.states,
      budget_exceeded: c.budgetExceeded,
      final_ball: [s1.ballY, s1.ballX],
      exit: [s1.exitY, s1.exitX],
      actions_sha256: actionsSha,
      state_sha256: st1,
      solve_ms: c.solveMs,
      v1_solved: c.v1Solved,
      v1_moves: c.v1Moves,
      v1_expanded_nodes: c.v1Expanded,
      v1_solve_ms: c.v1SolveMs,
    },
  };

  const outFile = `${GAME_ID}_${c.key}_tas_v2.json`;
  fs.writeFileSync(path.join(outDir, outFile), JSON.stringify(record, null, 2) + "\n");

  results.push({
    level_id: c.key,
    file: outFile,
    v1_solved: c.v1Solved,
    v1_moves: c.v1Moves,
    v1_expanded: c.v1Expanded,
    v2_solved: s1.solved,
    v2_optimal: c.optimal && s1.solved,
    v2_moves: s1.stepsCount,
    v2_pushes: s1.pushesCount,
    v2_bumps: s1.bumpsCount,
    v2_expanded: c.expanded,
    v2_states: c.states,
    v2_solve_ms: c.solveMs,
    final_ball: [s1.ballY, s1.ballX],
    exit: [s1.exitY, s1.exitX],
    determinism_hash: dh1,
    actions_sha256: actionsSha,
    state_sha256: st1,
    verified_double_run: true,
  });

  console.log(`${c.key}: solved=${s1.solved} optimal=${c.optimal && s1.solved} moves=${s1.stepsCount} pushes=${s1.pushesCount} bumps=${s1.bumpsCount} ball=[${s1.ballY},${s1.ballX}] det=${dh1}`);
}

fs.writeFileSync(path.join(__dirname, "summary_v2.json"), JSON.stringify({
  game_id: GAME_ID,
  commit_sha: COMMIT_SHA,
  agent_id: AGENT_ID,
  double_run_verified: results.every((r) => r.verified_double_run),
  results,
}, null, 2) + "\n");
