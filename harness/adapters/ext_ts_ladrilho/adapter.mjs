import crypto from "node:crypto";
import {
  CENTER,
  COLOR_BONUS,
  COL_BONUS,
  FLOOR,
  NUM_COLORS,
  NUM_ROWS,
  ROW_BONUS,
  apply,
  clone,
  completedColors,
  completedCols,
  completedRows,
  decodeAction,
  floorPenalty,
  legalActions,
  newGame,
  outcome,
  placementValue,
  toCanonical,
  wallCol,
  wallCompletedColors,
  wallCompletedCols,
  wallCompletedRows,
} from "./upstream/src/index.ts";

export function sha256Hex(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function sha256Prefixed(value) {
  return `sha256:${sha256Hex(value)}`;
}

/**
 * Speculatively resolve a player's current pattern lines and floor penalty
 * without mutating the state, returning projected score and wall metrics.
 */
function projectPlayer(s, p) {
  const wall = s.walls[p].slice();
  const plColor = s.plColor[p];
  const plCount = s.plCount[p];
  let tilingGain = 0;
  let partialValue = 0;
  let completedThisRound = 0;

  for (let r = 0; r < NUM_ROWS; r++) {
    const cap = r + 1;
    const count = plCount[r];
    const color = plColor[r];
    if (count <= 0 || color < 0) continue;
    const col = wallCol(r, color);
    if (count >= cap) {
      tilingGain += placementValue(wall, r, col);
      wall[r * 5 + col] = 1;
      completedThisRound++;
    } else {
      // Partial line potential scaled by completion fraction and projected adjacency
      const frac = count / cap;
      const projAdj = placementValue(wall, r, col);
      partialValue += frac * (0.65 + 0.35 * projAdj);
      // Slight penalty for leaving nearly empty long rows near late game
      if (cap >= 4 && count === 1) partialValue -= 0.15;
    }
  }

  const fPen = floorPenalty(s, p);
  const scoreAfterRound = Math.max(0, s.scores[p] + tilingGain + fPen);

  const rowsDone = wallCompletedRows(wall);
  const colsDone = wallCompletedCols(wall);
  const colorsDone = wallCompletedColors(wall);

  // Bonus proximity: reward columns and colors close to completion
  let rowProg = 0;
  let colProg = 0;
  let colorProg = 0;
  for (let r = 0; r < NUM_ROWS; r++) {
    let rc = 0;
    for (let c = 0; c < 5; c++) rc += wall[r * 5 + c];
    if (rc < 5 && rc >= 2) rowProg += (rc - 1) * 0.28;
  }
  for (let c = 0; c < 5; c++) {
    let cc = 0;
    for (let r = 0; r < NUM_ROWS; r++) cc += wall[r * 5 + c];
    if (cc < 5 && cc >= 2) colProg += (cc === 4 ? 2.6 : cc === 3 ? 1.15 : 0.35);
    // Favor center columns slightly for future adjacency
    if (c === 1 || c === 2 || c === 3) colProg += cc * 0.08;
  }
  for (let color = 0; color < NUM_COLORS; color++) {
    let kc = 0;
    for (let r = 0; r < NUM_ROWS; r++) {
      kc += wall[r * 5 + wallCol(r, color)];
    }
    if (kc < 5 && kc >= 2) colorProg += (kc === 4 ? 3.5 : kc === 3 ? 1.5 : 0.4);
  }

  const exactBonuses =
    rowsDone * ROW_BONUS + colsDone * COL_BONUS + colorsDone * COLOR_BONUS;

  // Marker advantage: holding first-player marker helps in the next round
  const markerBonus = s.floorMarker[p] ? 0.55 : 0;

  return {
    scoreAfterRound,
    exactBonuses,
    rowsDone,
    colsDone,
    colorsDone,
    completedThisRound,
    partialValue,
    rowProg,
    colProg,
    colorProg,
    fPen,
    markerBonus,
    totalEval:
      scoreAfterRound +
      exactBonuses +
      partialValue +
      rowProg +
      colProg +
      colorProg +
      markerBonus,
  };
}

function evaluateStateFor(s, perspectivePlayer) {
  const opp = perspectivePlayer === 0 ? 1 : 0;
  if (s.isTerminal) {
    const res = outcome(s);
    const margin = s.scores[perspectivePlayer] - s.scores[opp];
    if (res === (perspectivePlayer === 0 ? 1 : -1)) return 10000 + margin;
    if (res === 0) return margin;
    return -10000 + margin;
  }
  const me = projectPlayer(s, perspectivePlayer);
  const op = projectPlayer(s, opp);
  return me.totalEval - op.totalEval;
}

/**
 * Fixed deterministic opponent (Player 1):
 * Balances pattern line progress, avoids heavy floor overflow, and favors
 * immediate adjacency without multi-ply search.
 */
export function chooseOpponentBalanced(s) {
  const actions = legalActions(s);
  const p = s.currentPlayer;
  let bestAction = actions[0];
  let bestScore = -Infinity;

  for (const a of actions) {
    const [src, color, dest] = decodeAction(a);
    const pool = src === CENTER ? s.center : s.factories[src];
    const takeCount = pool[color];
    let score = 0;

    if (dest === FLOOR) {
      score = -10 * takeCount - 5;
    } else {
      const cap = dest + 1;
      const held = s.plCount[p][dest];
      const fit = Math.min(cap - held, takeCount);
      const overflow = Math.max(0, takeCount - (cap - held));
      const completes = held + fit === cap ? 1 : 0;
      const col = wallCol(dest, color);
      const adj = placementValue(s.walls[p], dest, col);

      score = fit * 3.0 + completes * (2.5 + adj * 1.1) - overflow * 2.4;
      if (dest === 0 && fit === 1) score += 0.5;
    }

    if (src === CENTER && s.markerInCenter) score -= 1.2;

    if (score > bestScore) {
      bestScore = score;
      bestAction = a;
    }
  }
  return bestAction;
}

/**
 * Baseline Player 0 policy:
 * Greedy immediate placement — maximizes tiles placed onto pattern lines and
 * immediate adjacency value, with only basic floor overflow avoidance and zero lookahead.
 */
export function chooseBaselineGreedy(s) {
  const actions = legalActions(s);
  const p = s.currentPlayer;
  let bestAction = actions[0];
  let bestScore = -Infinity;

  for (const a of actions) {
    const [src, color, dest] = decodeAction(a);
    const pool = src === CENTER ? s.center : s.factories[src];
    const takeCount = pool[color];
    let score = 0;

    if (dest === FLOOR) {
      score = -100 - takeCount;
    } else {
      const cap = dest + 1;
      const held = s.plCount[p][dest];
      const fit = Math.min(cap - held, takeCount);
      const overflow = Math.max(0, takeCount - (cap - held));
      const col = wallCol(dest, color);
      const adj = placementValue(s.walls[p], dest, col);
      // Purely local greedy score: fit as many tiles as possible + immediate placementValue
      score = fit * 4.0 + adj * 0.8 - overflow * 1.0;
    }

    if (score > bestScore) {
      bestScore = score;
      bestAction = a;
    }
  }
  return bestAction;
}

/**
 * TAS Player 0 policy:
 * Deterministic lookahead (1-ply exact opponent reply + top-K 2-ply refinement)
 * using speculative round-end wall evaluation, floor penalty avoidance, and
 * row/column/color bonus optimization.
 */
export function chooseTasLookahead(s) {
  const actions = legalActions(s);
  if (actions.length === 1) return actions[0];

  const myPlayer = s.currentPlayer;
  const oppPlayer = myPlayer === 0 ? 1 : 0;

  // Step 1: score every legal action after 1-ply opponent deterministic reply
  const candidates = [];
  for (const a of actions) {
    const ns = clone(s);
    const prevRound = ns.roundIndex;
    apply(ns, a);

    // If round ended or game ended, evaluate directly
    if (ns.isTerminal || ns.roundIndex > prevRound) {
      candidates.push({ action: a, score: evaluateStateFor(ns, myPlayer), ns, endedRound: true });
      continue;
    }

    // Opponent deterministic reply
    if (ns.currentPlayer === oppPlayer) {
      const oa = chooseOpponentBalanced(ns);
      apply(ns, oa);
    }

    candidates.push({
      action: a,
      score: evaluateStateFor(ns, myPlayer),
      ns,
      endedRound: ns.isTerminal || ns.roundIndex > prevRound,
    });
  }

  candidates.sort((x, y) => y.score - x.score || x.action - y.action);

  // Step 2: refine top-K candidates with 1 more ply of (my best reply -> opponent reply)
  const topK = Math.min(8, candidates.length);
  let bestAction = candidates[0].action;
  let bestScore = -Infinity;

  for (let i = 0; i < topK; i++) {
    const cand = candidates[i];
    if (cand.endedRound || cand.ns.isTerminal || cand.ns.currentPlayer !== myPlayer) {
      if (cand.score > bestScore || (cand.score === bestScore && cand.action < bestAction)) {
        bestScore = cand.score;
        bestAction = cand.action;
      }
      continue;
    }

    // Pick my best 2nd-ply response on cand.ns
    const followActions = legalActions(cand.ns);
    let followBest = -Infinity;
    for (const fa of followActions) {
      const fs = clone(cand.ns);
      const pr = fs.roundIndex;
      apply(fs, fa);
      if (!fs.isTerminal && fs.roundIndex === pr && fs.currentPlayer === oppPlayer) {
        const oa2 = chooseOpponentBalanced(fs);
        apply(fs, oa2);
      }
      const ev = evaluateStateFor(fs, myPlayer);
      if (ev > followBest) followBest = ev;
    }

    const blended = 0.3 * cand.score + 0.7 * followBest;
    if (blended > bestScore || (blended === bestScore && cand.action < bestAction)) {
      bestScore = blended;
      bestAction = cand.action;
    }
  }

  return bestAction;
}

export function formatAction(action) {
  const [src, color, dest] = decodeAction(action);
  const srcStr = src === CENTER ? "C" : `F${src}`;
  const destStr = dest === FLOOR ? "FL" : `R${dest}`;
  return `${srcStr}:c${color}->${destStr}`;
}

export function runMatch(scenario, policy) {
  const t0 = performance.now();
  const s = newGame(scenario.rng_seed);
  const actions = [];
  const rawActions = [];

  while (!s.isTerminal) {
    let a;
    if (s.currentPlayer === 0) {
      a =
        policy.agent_id === "tas_lookahead_bonus_v1"
          ? chooseTasLookahead(s)
          : chooseBaselineGreedy(s);
    } else {
      a = chooseOpponentBalanced(s);
    }
    rawActions.push(a);
    actions.push(`P${s.currentPlayer}:${formatAction(a)}`);
    apply(s, a);
  }

  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(4));
  const res = outcome(s); // +1 P0 win, -1 P1 win, 0 draw
  const solved = res === 1;
  const outcomeLabel = res === 1 ? "win" : res === 0 ? "draw" : "loss";

  const canonical = toCanonical(s);
  const stateJson = JSON.stringify(canonical);
  const actionsJson = JSON.stringify(actions);

  const state_sha256 = sha256Prefixed(stateJson);
  const actions_sha256 = sha256Prefixed(actionsJson);
  const determinism_hash = sha256Prefixed(`${scenario.rng_seed}|${policy.agent_id}|${actions_sha256}|${state_sha256}`);

  const p0Rows = completedRows(s, 0);
  const p0Cols = completedCols(s, 0);
  const p0Colors = completedColors(s, 0);
  const p1Rows = completedRows(s, 1);
  const p1Cols = completedCols(s, 1);
  const p1Colors = completedColors(s, 1);

  return {
    schema_version: "1.0",
    game_id: "ext_ts_ladrilho",
    commit_sha: "4469b797747ab225ad43754c813823fd7e40a253",
    level_id: scenario.level_id,
    rng_seed: scenario.rng_seed,
    tick_rate_hz: 60,
    actions,
    final_score: s.scores[0],
    frames_or_moves: actions.length,
    metric_label: "Score",
    higher_is_better: true,
    solved,
    determinism_hash,
    agent_id: policy.agent_id,
    verified_at: new Date().toISOString(),
    verified_double_run: false,
    notes: `Upstream https://github.com/gcangussu/ladrilho (MIT, commit 4469b797747a). seed=${scenario.rng_seed}, policy=${policy.agent_id}, opponent=opponent_balanced_v1, outcome=${outcomeLabel}, solved=${solved}, p0_score=${s.scores[0]}, p1_score=${s.scores[1]}, margin=${s.scores[0] - s.scores[1]}, rounds=${s.roundIndex}, moves=${actions.length}, p0_bonuses=(R:${p0Rows},C:${p0Cols},K:${p0Colors}).`,
    extra: {
      upstream_repo: "https://github.com/gcangussu/ladrilho",
      license: "MIT",
      shim: "ts_shim.mjs (ESM resolve hook mapping relative .js imports to .ts)",
      agent_tier: policy.tier,
      opponent_id: "opponent_balanced_v1",
      description: scenario.description,
      outcome: outcomeLabel,
      solved,
      p0_score: s.scores[0],
      p1_score: s.scores[1],
      score_margin: s.scores[0] - s.scores[1],
      rounds_played: s.roundIndex,
      exhausted: s.exhausted,
      p0_completed_rows: p0Rows,
      p0_completed_cols: p0Cols,
      p0_completed_colors: p0Colors,
      p1_completed_rows: p1Rows,
      p1_completed_cols: p1Cols,
      p1_completed_colors: p1Colors,
      actions_sha256,
      state_sha256,
      replay_verified: false,
      double_run_match: false,
      elapsed_sec: elapsedSec,
    },
  };
}
