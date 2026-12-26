import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SCENARIOS } from "./scenarios.mjs";
import { AGENTS, DEFAULT_SEED, Puzzle, Scoring, verifyReplay } from "./solver.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GAME_ID = "ext_js_quindici";
const UPSTREAM_REPO = "justinpobrien/quindici";
const UPSTREAM_URL = "https://github.com/justinpobrien/quindici";
const COMMIT_SHA = "af927ecf7f66680360bdc66ca766e6e61e38c6d2";
const OUT_DIR = process.env.OUT_DIR || path.resolve(__dirname, "runs");
const VERIFIED_AT = process.env.VERIFIED_AT || new Date().toISOString();

function sha256Hex(obj) {
  const s = typeof obj === "string" ? obj : JSON.stringify(obj);
  return "sha256:" + crypto.createHash("sha256").update(s, "utf8").digest("hex");
}

function runOne(scenario, agentDef) {
  const t0 = performance.now();
  const res = agentDef.solve(scenario.board, scenario);
  const elapsedMs = Number((performance.now() - t0).toFixed(2));
  const check = verifyReplay(scenario.board, res.actions);
  if (!check.valid || check.solved !== res.solved) {
    throw new Error(
      `Replay mismatch for ${scenario.id} / ${agentDef.id}: valid=${check.valid}, check.solved=${check.solved}, res.solved=${res.solved}, err=${check.error}`
    );
  }
  const actionsSha = sha256Hex(res.actions);
  const stateObj = {
    level_id: scenario.id,
    initial_hex: scenario.hex,
    final_hex: Puzzle.toHex(check.finalBoard),
    solved: check.solved,
    status: res.status,
    moves: res.actions.length,
    initial_h: res.initialH,
    final_h: res.finalH,
    bounds_visited: res.boundsVisited,
  };
  const stateSha = sha256Hex(stateObj);
  const detHash = sha256Hex({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.id,
    agent_id: agentDef.id,
    rng_seed: DEFAULT_SEED,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
  });
  return { res, check, elapsedMs, actionsSha, stateSha, detHash };
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const rows = [];
let allVerified = true;

for (const scenario of SCENARIOS) {
  // Run upstream IDA* first to determine exact optimal par for Quindici scoring.
  const idastarAgent = AGENTS.find((a) => a.id === "upstream_idastar");
  const parRun = runOne(scenario, idastarAgent);
  if (!parRun.check.solved) {
    throw new Error(`Expected IDA* to solve ${scenario.id}`);
  }
  const par = parRun.res.actions.length;

  for (const agentDef of AGENTS) {
    const r1 = runOne(scenario, agentDef);
    const r2 = runOne(scenario, agentDef);
    const ok =
      r1.detHash === r2.detHash &&
      r1.actionsSha === r2.actionsSha &&
      r1.stateSha === r2.stateSha;
    if (!ok) allVerified = false;

    const solved = r1.check.solved;
    const moves = r1.res.actions.length;
    const scoreDetail = solved
      ? Scoring.score({ par, moves, seconds: 0, hints: 0 })
      : { score: 0, precision: 0, pace: 1, moves };
    const finalScore = scoreDetail.score;

    const fname = `${GAME_ID}_${scenario.id}_${agentDef.id}.json`;
    const replay = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: scenario.id,
      rng_seed: DEFAULT_SEED,
      tick_rate_hz: 0,
      actions: r1.res.actions,
      final_score: finalScore,
      frames_or_moves: moves,
      metric_label: "Quindici precision score (solved: round(1000 * (par / moves)^2), unsolved: 0)",
      higher_is_better: true,
      solved,
      determinism_hash: r1.detHash,
      agent_id: agentDef.id,
      verified_at: VERIFIED_AT,
      verified_double_run: ok,
      notes: `Upstream ${UPSTREAM_URL} (MIT, commit ${COMMIT_SHA.slice(0, 12)}). puzzle=${scenario.id} (${scenario.difficulty}, walk=${scenario.walkSteps}, hex=${scenario.hex}, par=${par}), agent=${agentDef.id}, status=${r1.res.status}, solved=${solved}, moves=${moves}, score=${finalScore}, final_h=${r1.res.finalH}, upstream_valid=${r1.check.valid}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_url: UPSTREAM_URL,
        license: "MIT",
        difficulty: scenario.difficulty,
        walk_steps: scenario.walkSteps,
        walk_seed: scenario.walkSeed,
        initial_hex: scenario.hex,
        initial_board: scenario.board,
        final_hex: Puzzle.toHex(r1.check.finalBoard),
        final_board: r1.check.finalBoard,
        optimal_par: par,
        max_greedy_moves: scenario.maxGreedyMoves,
        agent_tier: agentDef.tier,
        agent_label: agentDef.label,
        status: r1.res.status,
        solved,
        moves,
        precision: Number(scoreDetail.precision.toFixed(6)),
        initial_h: r1.res.initialH,
        final_h: r1.res.finalH,
        bounds_visited: r1.res.boundsVisited,
        upstream_valid: r1.check.valid,
        elapsed_ms: r1.elapsedMs,
        actions_sha256: r1.actionsSha,
        state_sha256: r1.stateSha,
        replay_verified: ok,
      },
    };
    fs.writeFileSync(path.join(OUT_DIR, fname), JSON.stringify(replay, null, 2) + "\n", "utf8");
    rows.push({
      file: fname,
      scenario: scenario.id,
      diff: scenario.difficulty,
      walk: scenario.walkSteps,
      hex: scenario.hex,
      par,
      agent: agentDef.id,
      status: r1.res.status,
      solved,
      moves,
      score: finalScore,
      initialH: r1.res.initialH,
      finalH: r1.res.finalH,
      bounds: r1.res.boundsVisited.length,
      ok,
      ms: r1.elapsedMs,
      det: r1.detHash,
      act: r1.actionsSha,
      st: r1.stateSha,
    });
  }
}

console.log(JSON.stringify({ allVerified, count: rows.length, rows }, null, 2));
if (!allVerified) {
  process.exit(1);
}
