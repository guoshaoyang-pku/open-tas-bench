// Headless open-tas-bench adapter for braedonsaunders/parlour (game-freecell).
// Imports upstream @parlour/engine and @parlour/game-freecell directly via ts_shim.mjs.
import "./ts_shim.mjs";
import crypto from "node:crypto";
import { createSession, sessionApply } from "@parlour/engine";
import {
  SUITS,
  freecellConfig,
  freecellGame,
  legalMovesFor,
  rankOfCard,
  solveFreecell,
} from "./upstream/packages/game-freecell/src/index.ts";

export const GAME_ID = "ext_ts_parlour";
export const UPSTREAM_REPO = "https://github.com/braedonsaunders/parlour";
export const COMMIT_SHA = "e0e38e961f096116d3875d7c19802c8e4fb5f49d";
export const LICENSE = "MIT";

export const BASELINE_MOVE_BUDGET = 200;
export const TAS_NODE_BUDGET = 500_000;
export const TAS_MAX_DEPTH = 500;

function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str, "utf8").digest("hex");
}

function foundationTotal(state) {
  let total = 0;
  for (const suit of SUITS) {
    total += state.foundations[suit].length;
  }
  return total;
}

export function serializeState(state) {
  const f = SUITS.map((s) => `${s}:${state.foundations[s].join(",")}`).join("|");
  const c = state.cells.map((x) => x ?? "_").join(",");
  const t = state.tableau.map((col) => col.join(",")).join("|");
  return `stage=${state.stage};moves=${state.moves};f=[${f}];c=[${c}];t=[${t}]`;
}

function canonicalStateKey(state) {
  const f = SUITS.map((s) => state.foundations[s].length).join(",");
  const c = state.cells.map((x) => x ?? "_").sort().join(",");
  const t = state.tableau.map((col) => col.join(",")).sort().join("|");
  return `${f};${c};${t}`;
}

export function formatMove(move) {
  const p = move.payload ?? {};
  switch (move.id) {
    case "tableau.toFoundation":
      return `t2f:c${p.from}`;
    case "cell.toFoundation":
      return `c2f:${p.from}`;
    case "tableau.toCell":
      return `t2c:c${p.from}->${p.to}`;
    case "cell.toTableau":
      return `c2t:${p.from}->c${p.to}`;
    case "cell.toCell":
      return `c2c:${p.from}->${p.to}`;
    case "tableau.move":
      return `t2t:c${p.from}[${p.card}]->c${p.to}`;
    case "foundation.toTableau":
      return `f2t:${p.suit}->c${p.to}`;
    default:
      return `${move.id}:${JSON.stringify(p)}`;
  }
}

function applyMove(session, move) {
  const outcome = sessionApply(freecellGame, session, 0, move.id, move.payload);
  if (outcome.rejected) {
    throw new Error(`Rejected move ${formatMove(move)}: ${outcome.rejected.code}`);
  }
  return outcome.session;
}

function openSession(scenario) {
  return createSession(freecellGame, {
    seed: scenario.rng_seed,
    config: freecellConfig.resolve({ freeCells: scenario.free_cells }),
    seats: 1,
  });
}

function scoreBaselineMove(state, move) {
  if (move.id === "tableau.toFoundation" || move.id === "cell.toFoundation") {
    return 1000;
  }
  if (move.id === "foundation.toTableau") {
    return -500;
  }
  if (move.id === "cell.toCell") {
    return -400;
  }
  const p = move.payload ?? {};
  if (move.id === "cell.toTableau") {
    const dest = state.tableau[p.to];
    if (dest.length > 0) return 220; // build on existing descending run
    return 80; // park in empty column
  }
  if (move.id === "tableau.move") {
    const src = state.tableau[p.from];
    const dest = state.tableau[p.to];
    const idx = src.indexOf(p.card);
    const exposesCard = idx > 0;
    const emptiesCol = idx === 0;
    const srcTopRank = idx > 0 ? rankOfCard(src[idx - 1]) : 99;
    // Don't shuffle an entire column into an empty column
    if (emptiesCol && dest.length === 0) return -300;
    if (dest.length > 0) {
      let s = 200;
      if (emptiesCol) s += 120;
      if (exposesCard) s += Math.max(0, 20 - srcTopRank) * 4;
      // Prefer moving larger packed runs
      s += (src.length - idx) * 5;
      return s;
    }
    // Moving to an empty column only makes sense if it exposes buried cards
    if (exposesCard) return 40 + Math.max(0, 20 - srcTopRank) * 2;
    return -100;
  }
  if (move.id === "tableau.toCell") {
    const src = state.tableau[p.from];
    const topIdx = src.length - 1;
    if (topIdx === 0) return 10; // empties column
    const buriedRank = rankOfCard(src[topIdx - 1]);
    return 30 + Math.max(0, 20 - buriedRank) * 3;
  }
  return 0;
}

export function runBaselineGreedy(scenario, moveBudget = BASELINE_MOVE_BUDGET) {
  const t0 = performance.now();
  let session = openSession(scenario);
  const actions = [];
  const visited = new Set([canonicalStateKey(session.state)]);
  let outcome = "move_limit";
  let budgetExceeded = false;

  for (let step = 0; step < moveBudget; step++) {
    if (session.state.stage === "won" || foundationTotal(session.state) === 52) {
      outcome = "solved";
      break;
    }
    const legal = legalMovesFor(session.state);
    if (legal.length === 0) {
      outcome = "no_legal_moves";
      break;
    }

    // Score and pick highest-scoring unvisited move
    const candidates = [];
    for (let i = 0; i < legal.length; i++) {
      const m = legal[i];
      const nextSession = applyMove(session, m);
      const key = canonicalStateKey(nextSession.state);
      if (visited.has(key)) continue;
      candidates.push({
        move: m,
        nextSession,
        key,
        score: scoreBaselineMove(session.state, m),
        idx: i,
      });
    }

    if (candidates.length === 0) {
      outcome = "dead_end_cycle";
      break;
    }

    candidates.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));
    const chosen = candidates[0];
    visited.add(chosen.key);
    actions.push(formatMove(chosen.move));
    session = chosen.nextSession;

    if (session.state.stage === "won" || foundationTotal(session.state) === 52) {
      outcome = "solved";
      break;
    }
  }

  if (outcome === "move_limit") {
    budgetExceeded = true;
  }

  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(4));
  const fTotal = foundationTotal(session.state);
  const solved = outcome === "solved" && fTotal === 52;
  const finalState = serializeState(session.state);
  const actionsSha = sha256Hex(JSON.stringify(actions));
  const stateSha = sha256Hex(finalState);
  const agentId = "baseline_greedy_v1";

  const detPayload = JSON.stringify({
    game_id: GAME_ID,
    level_id: scenario.level_id,
    rng_seed: scenario.rng_seed,
    agent_id: agentId,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
    final_score: fTotal,
    solved,
  });

  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.level_id,
    rng_seed: scenario.rng_seed,
    tick_rate_hz: 60,
    actions,
    final_score: fTotal,
    frames_or_moves: actions.length,
    metric_label: "Foundation Cards",
    higher_is_better: true,
    solved,
    determinism_hash: sha256Hex(detPayload),
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: false,
    notes: `Upstream ${UPSTREAM_REPO} (${LICENSE}, commit ${COMMIT_SHA.slice(0, 12)}). preset=${scenario.rules_preset}, free_cells=${scenario.free_cells}, outcome=${outcome}, solved=${solved}, foundation_cards=${fTotal}/52, moves=${actions.length}, budget=${moveBudget}.`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      license: LICENSE,
      shim: "ts_shim.mjs (@parlour/engine alias + pure_rand_shim.mjs + extensionless .ts resolve)",
      agent_tier: "baseline",
      rules_preset: scenario.rules_preset,
      free_cells: scenario.free_cells,
      difficulty: scenario.difficulty,
      description: scenario.description,
      outcome,
      solved,
      budget_exceeded: budgetExceeded,
      move_budget: moveBudget,
      foundation_cards: fTotal,
      solver_nodes: 0,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      replay_verified: solved,
      double_run_match: false,
      elapsed_sec: elapsedSec,
    },
  };
}

export function runTasSolver(scenario, nodeBudget = TAS_NODE_BUDGET, maxDepth = TAS_MAX_DEPTH) {
  const t0 = performance.now();
  let session = openSession(scenario);
  const res = solveFreecell(session.state, { nodeBudget, maxDepth });
  const actions = [];
  let replayVerified = false;
  let outcome = res.outcome;

  if (res.outcome === "solved") {
    for (const move of res.line) {
      session = applyMove(session, move);
      actions.push(formatMove(move));
    }
    replayVerified = session.state.stage === "won" && foundationTotal(session.state) === 52;
    if (!replayVerified) {
      outcome = "replay_mismatch";
    }
  }

  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(4));
  const fTotal = foundationTotal(session.state);
  const solved = res.outcome === "solved" && replayVerified;
  const budgetExceeded = res.outcome === "budget";
  const finalState = serializeState(session.state);
  const actionsSha = sha256Hex(JSON.stringify(actions));
  const stateSha = sha256Hex(finalState);
  const agentId = "tas_solver_bestfirst_v1";

  const detPayload = JSON.stringify({
    game_id: GAME_ID,
    level_id: scenario.level_id,
    rng_seed: scenario.rng_seed,
    agent_id: agentId,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
    final_score: fTotal,
    solved,
  });

  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.level_id,
    rng_seed: scenario.rng_seed,
    tick_rate_hz: 60,
    actions,
    final_score: fTotal,
    frames_or_moves: actions.length,
    metric_label: "Foundation Cards",
    higher_is_better: true,
    solved,
    determinism_hash: sha256Hex(detPayload),
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: false,
    notes: `Upstream ${UPSTREAM_REPO} (${LICENSE}, commit ${COMMIT_SHA.slice(0, 12)}). preset=${scenario.rules_preset}, free_cells=${scenario.free_cells}, outcome=${outcome}, solved=${solved}, foundation_cards=${fTotal}/52, moves=${actions.length}, solver_nodes=${res.nodes}, budget=${nodeBudget}.`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      license: LICENSE,
      shim: "ts_shim.mjs (@parlour/engine alias + pure_rand_shim.mjs + extensionless .ts resolve)",
      agent_tier: "tas",
      rules_preset: scenario.rules_preset,
      free_cells: scenario.free_cells,
      difficulty: scenario.difficulty,
      description: scenario.description,
      outcome,
      solved,
      budget_exceeded: budgetExceeded,
      node_budget: nodeBudget,
      max_depth: maxDepth,
      foundation_cards: fTotal,
      solver_nodes: res.nodes,
      solver_moves_reported: res.moves,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      replay_verified: replayVerified,
      double_run_match: false,
      elapsed_sec: elapsedSec,
    },
  };
}
