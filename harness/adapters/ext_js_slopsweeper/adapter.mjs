import crypto from "node:crypto";
import fs from "node:fs";
import module from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO_DIR = path.resolve(process.argv[2] || "/dev/shm/batch45_work/mrybok__SlopSweeper");
const OUT_DIR = path.resolve(process.argv[3] || "/dev/shm/slopsweeper_work/runs");
const SUMMARY_PATH = path.resolve(process.argv[4] || "/dev/shm/slopsweeper_work/summary.json");

const COMMIT_SHA = "0bb1536ec23844621b268d4e513bce7e9d02615831a5dfb5a1e8a6c267a72ac0";
const GAME_ID = "ext_js_slopsweeper";
const UPSTREAM_REPO = "mrybok/SlopSweeper";
const LICENSE = "MIT";

// Resolve extensionless TypeScript imports inside src/core/
module.registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL &&
      context.parentURL.startsWith("file://") &&
      !path.extname(specifier)
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const base = path.resolve(parentDir, specifier);
      const asFile = base + ".ts";
      if (fs.existsSync(asFile)) {
        return { url: pathToFileURL(asFile).href, shortCircuit: true };
      }
      const asIndex = path.join(base, "index.ts");
      if (fs.existsSync(asIndex)) {
        return { url: pathToFileURL(asIndex).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const coreGame = await import(pathToFileURL(path.join(REPO_DIR, "src/core/game.ts")).href);
const coreBoard = await import(pathToFileURL(path.join(REPO_DIR, "src/core/board.ts")).href);
const coreBoards = await import(pathToFileURL(path.join(REPO_DIR, "src/core/boards.ts")).href);
const corePolicy = await import(pathToFileURL(path.join(REPO_DIR, "src/core/policy/index.ts")).href);
const coreRng = await import(pathToFileURL(path.join(REPO_DIR, "src/core/rng.ts")).href);
const coreSolver = await import(pathToFileURL(path.join(REPO_DIR, "src/core/solver/index.ts")).href);
const coreTypes = await import(pathToFileURL(path.join(REPO_DIR, "src/core/types.ts")).href);

const { createGame, isActive, reveal, toView } = coreGame;
const { colOf, rowOf, tileCount } = coreBoard;
const { PRESETS } = coreBoards;
const { policyNamed } = corePolicy;
const { createRng } = coreRng;
const { solve } = coreSolver;
const { CLOSED } = coreTypes;

const SCENARIOS = [
  { level_id: "easy_area_s42", config: PRESETS.easy, start: "area", seed: 42 },
  { level_id: "easy_tile_s99", config: PRESETS.easy, start: "tile", seed: 99 },
  { level_id: "normal_area_s42", config: PRESETS.normal, start: "area", seed: 42 },
  { level_id: "normal_tile_s99", config: PRESETS.normal, start: "tile", seed: 99 },
  { level_id: "difficult_area_s42", config: PRESETS.difficult, start: "area", seed: 42 },
  { level_id: "difficult_tile_s99", config: PRESETS.difficult, start: "tile", seed: 99 },
  { level_id: "difficult_area_s1337", config: PRESETS.difficult, start: "area", seed: 1337 },
  {
    level_id: "custom_dense_12x12_m28_area_s7",
    config: { rows: 12, cols: 12, mines: 28 },
    start: "area",
    seed: 7,
  },
];

function sha256(obj) {
  const s = typeof obj === "string" ? obj : JSON.stringify(obj);
  return "sha256:" + crypto.createHash("sha256").update(s).digest("hex");
}

function stateDigestPayload(state) {
  return {
    rows: state.config.rows,
    cols: state.config.cols,
    mines: state.config.mines,
    start: state.start,
    seed: state.seed,
    status: state.status,
    openCount: state.openCount,
    flagCount: state.flagCount,
    exploded: state.exploded,
    tiles: Array.from(state.tiles),
    mineMask: Array.from(state.mineMask),
  };
}

function runEpisode(scenario, policyRole) {
  const { config, start, seed } = scenario;
  const upstreamPolicyName =
    policyRole === "baseline"
      ? start === "area"
        ? "certain-centre"
        : "certain-corner"
      : start === "area"
        ? "trade-centre"
        : "trade-corner";
  const agentId =
    policyRole === "baseline"
      ? `baseline_${upstreamPolicyName}`
      : `tas_exact_${upstreamPolicyName}`;
  const named = policyNamed(upstreamPolicyName);
  if (!named) {
    throw new Error(`Unknown upstream policy: ${upstreamPolicyName}`);
  }
  const policy = named.guess;
  const random = createRng((seed ^ 0x9e3779b9) >>> 0);

  let game = createGame(config, seed, start);
  const actions = [];
  let guesses = 0;
  let tied = 0;
  let equals = 0;
  let solves = 0;
  let partialSolves = 0;
  let moveStep = 0;

  const pick = { tile: -1, among: 0 };
  const picked = (tile, among) => {
    pick.tile = tile;
    pick.among = among;
  };

  while (isActive(game.status)) {
    const view = toView(game);
    const solver = solve(view);
    solves++;
    if (solver.status === "inconsistent") {
      throw new Error(`${scenario.level_id}/${policyRole}: inconsistent solver state`);
    }
    if (solver.status === "partial") partialSolves++;

    if (solver.safe.length > 0) {
      for (const tile of solver.safe) {
        if (!isActive(game.status)) break;
        const r = rowOf(config, tile);
        const c = colOf(config, tile);
        actions.push({ t: moveStep++, op: "reveal", row: r, col: c, kind: "safe" });
        game = reveal(game, tile);
      }
      continue;
    }

    pick.among = 0;
    const isOpening = game.status === "ready";
    const tile = policy({ view, solver, random, picked });
    if (view.cells[tile] !== CLOSED) {
      throw new Error(`${scenario.level_id}/${policyRole}: policy chose non-closed tile ${tile}`);
    }
    guesses++;
    if (pick.among > 1 && pick.tile === tile) {
      tied++;
      equals += pick.among;
    }
    const r = rowOf(config, tile);
    const c = colOf(config, tile);
    actions.push({
      t: moveStep++,
      op: "reveal",
      row: r,
      col: c,
      kind: isOpening ? "open" : "guess",
    });
    game = reveal(game, tile);
  }

  const safeTotal = tileCount(config) - config.mines;
  const solved = game.status === "won";
  const actionsSha = sha256(actions);
  const stateSha = sha256(stateDigestPayload(game));
  const determinismHash = sha256({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.level_id,
    rng_seed: seed,
    agent_id: agentId,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
    final_score: game.openCount,
    frames_or_moves: actions.length,
  });

  return {
    agent_id: agentId,
    upstream_policy: upstreamPolicyName,
    status: game.status,
    solved,
    final_score: game.openCount,
    safe_total: safeTotal,
    clear_ratio: Number((game.openCount / safeTotal).toFixed(6)),
    frames_or_moves: actions.length,
    guesses,
    tied_guesses: tied,
    tied_equals_sum: equals,
    solves,
    partial_solves: partialSolves,
    exploded: game.exploded,
    flag_count: game.flagCount,
    actions,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
    determinism_hash: determinismHash,
    final_state: game,
  };
}

function replayActionsOnly(scenario, actions) {
  let game = createGame(scenario.config, scenario.seed, scenario.start);
  for (const a of actions) {
    if (a.op !== "reveal") throw new Error(`Unsupported op in replay: ${a.op}`);
    const idx = a.row * scenario.config.cols + a.col;
    game = reveal(game, idx);
  }
  return sha256(stateDigestPayload(game));
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const verifiedAt = new Date().toISOString();
const summaryRuns = [];

for (const scenario of SCENARIOS) {
  for (const policyRole of ["baseline", "tas"]) {
    const t0 = performance.now();
    const r1 = runEpisode(scenario, policyRole);
    const r2 = runEpisode(scenario, policyRole);
    const replayStateSha = replayActionsOnly(scenario, r1.actions);
    const elapsedMs = Math.round(performance.now() - t0);

    const doubleRunOk =
      r1.determinism_hash === r2.determinism_hash &&
      r1.actions_sha256 === r2.actions_sha256 &&
      r1.state_sha256 === r2.state_sha256 &&
      r1.final_score === r2.final_score &&
      r1.frames_or_moves === r2.frames_or_moves &&
      r1.solved === r2.solved &&
      replayStateSha === r1.state_sha256;

    if (!doubleRunOk) {
      throw new Error(
        `Determinism check failed for ${scenario.level_id}/${policyRole}!`,
      );
    }

    const fileName = `${GAME_ID}_${scenario.level_id}_${policyRole}.json`;
    const filePath = path.join(OUT_DIR, fileName);
    const record = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: scenario.level_id,
      rng_seed: scenario.seed,
      tick_rate_hz: 0,
      actions: r1.actions,
      final_score: r1.final_score,
      frames_or_moves: r1.frames_or_moves,
      metric_label: "safe_tiles_opened",
      higher_is_better: true,
      determinism_hash: r1.determinism_hash,
      agent_id: r1.agent_id,
      verified_at: verifiedAt,
      verified_double_run: true,
      notes: `mrybok/SlopSweeper (${LICENSE}) ${scenario.config.rows}x${scenario.config.cols} mines=${scenario.config.mines} start=${scenario.start} policy=${r1.upstream_policy}`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        license: LICENSE,
        policy_role: policyRole,
        upstream_policy: r1.upstream_policy,
        status: r1.status,
        solved: r1.solved,
        safe_total: r1.safe_total,
        clear_ratio: r1.clear_ratio,
        rows: scenario.config.rows,
        cols: scenario.config.cols,
        mines: scenario.config.mines,
        start_rule: scenario.start,
        guesses: r1.guesses,
        tied_guesses: r1.tied_guesses,
        tied_equals_sum: r1.tied_equals_sum,
        solves: r1.solves,
        partial_solves: r1.partial_solves,
        exploded: r1.exploded,
        flag_count: r1.flag_count,
        actions_sha256: r1.actions_sha256,
        state_sha256: r1.state_sha256,
        replay_verified_action_only: true,
      },
    };
    fs.writeFileSync(filePath, JSON.stringify(record, null, 2) + "\n", "utf8");

    summaryRuns.push({
      file: fileName,
      level_id: scenario.level_id,
      rows: scenario.config.rows,
      cols: scenario.config.cols,
      mines: scenario.config.mines,
      start_rule: scenario.start,
      seed: scenario.seed,
      policy: policyRole,
      agent_id: r1.agent_id,
      upstream_policy: r1.upstream_policy,
      status: r1.status,
      solved: r1.solved,
      final_score: r1.final_score,
      safe_total: r1.safe_total,
      clear_ratio: r1.clear_ratio,
      frames_or_moves: r1.frames_or_moves,
      guesses: r1.guesses,
      tied_guesses: r1.tied_guesses,
      solves: r1.solves,
      partial_solves: r1.partial_solves,
      exploded: r1.exploded,
      determinism_hash: r1.determinism_hash,
      actions_sha256: r1.actions_sha256,
      state_sha256: r1.state_sha256,
      verified_double_run: true,
      replay_verified_action_only: true,
      elapsed_ms: elapsedMs,
    });
    console.log(
      `${fileName}: status=${r1.status} score=${r1.final_score}/${r1.safe_total} moves=${r1.frames_or_moves} guesses=${r1.guesses} partial=${r1.partial_solves} ok=true (${elapsedMs}ms)`,
    );
  }
}

const baselineWins = summaryRuns.filter((r) => r.policy === "baseline" && r.solved).length;
const tasWins = summaryRuns.filter((r) => r.policy === "tas" && r.solved).length;
const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  license: LICENSE,
  node_version: process.version,
  scenarios_count: SCENARIOS.length,
  runs_count: summaryRuns.length,
  baseline_wins: baselineWins,
  tas_wins: tasWins,
  verified_at: verifiedAt,
  runs: summaryRuns,
};
fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + "\n", "utf8");
console.log(`DONE: baseline_wins=${baselineWins}/${SCENARIOS.length}, tas_wins=${tasWins}/${SCENARIOS.length}`);
