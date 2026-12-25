#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  createSession,
  sessionApply,
  replaySession,
  stateHash,
  makeRng,
  freecellGame,
  freecellPlayerView,
  freecellLegalMovesFor,
  freecellHintFor,
  solveFreecell,
  klondikeGame,
  klondikePlayerView,
  klondikeLegalMovesFor,
  klondikeHintFor,
  solveKlondike,
  FREECELL_DECK,
  createCribbageDef,
  cribbagePegPlayScore,
  cribbageScoreShow,
  cribbageCardValue,
  cribbageRankOf,
  cribbageSuitOf,
  cribbageMakeEasyBot,
  cribbageMakeMediumBot,
  CRIBBAGE_EASY_PARAMS,
  CRIBBAGE_MEDIUM_PARAMS,
  CRIBBAGE_TARGET_SCORE,
} from "./core.mjs";

const GAME_ID = "ext_js_parlour";
const COMMIT_SHA = "e0e38e96";
const VERIFIED_AT = new Date().toISOString();
const OUT_DIR = process.argv[2] || "/tmp/parlour-adapter-work/runs";
fs.mkdirSync(OUT_DIR, { recursive: true });

function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function canonicalJson(value) {
  if (value === null || typeof value !== "object") {
    const j = JSON.stringify(value);
    return j === undefined ? "null" : j;
  }
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  return "{" + keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",") + "}";
}

function foundationTotal(state) {
  const f = state.foundations || {};
  return Object.values(f).reduce((acc, pile) => acc + (Array.isArray(pile) ? pile.length : 0), 0);
}

function logToActions(log) {
  return log.map((e, i) => ({
    i,
    s: e.seat,
    m: e.moveId ?? e.move ?? null,
    p: e.payload ?? null,
  }));
}

function doubleRunVerify(gameDef, seed, config, seats, session) {
  const replayed = replaySession(gameDef, seed, session.log, { config, seats });
  const h1 = stateHash(session.state);
  const h2 = stateHash(replayed.state);
  const a1 = sha256Hex(canonicalJson(logToActions(session.log)));
  const a2 = sha256Hex(canonicalJson(logToActions(replayed.log)));
  if (h1 !== h2 || a1 !== a2 || session.log.length !== replayed.log.length) {
    throw new Error(
      `Double-run mismatch for ${gameDef.id} seed=${seed}: h=${h1}/${h2}, a=${a1}/${a2}, len=${session.log.length}/${replayed.log.length}`,
    );
  }
  return { state_hash: h1, actions_sha256: a1 };
}

function buildReplayRecord({
  subgame,
  seed,
  variant,
  agentId,
  session,
  verify,
  finalScore,
  framesOrMoves,
  metricLabel,
  higherIsBetter,
  notes,
  extra,
}) {
  const actions = logToActions(session.log);
  const detHash = sha256Hex(
    canonicalJson({
      game_id: GAME_ID,
      subgame,
      commit_sha: COMMIT_SHA,
      rng_seed: seed,
      variant,
      final_state_hash: verify.state_hash,
      actions_sha256: verify.actions_sha256,
      final_score: finalScore,
      frames_or_moves: framesOrMoves,
    }),
  );
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: `${subgame}_s${seed}_${variant}`,
    rng_seed: seed,
    tick_rate_hz: 0,
    actions,
    final_score: finalScore,
    frames_or_moves: framesOrMoves,
    metric_label: metricLabel,
    higher_is_better: higherIsBetter,
    determinism_hash: detHash,
    agent_id: agentId,
    verified_at: VERIFIED_AT,
    verified_double_run: true,
    notes,
    extra: {
      subgame,
      variant,
      state_hash: verify.state_hash,
      actions_sha256: verify.actions_sha256,
      ...extra,
    },
  };
}

// ---------- FREECELL ----------
function runFreecellBaseline(seed, maxMoves = 400) {
  const currentDef = freecellGame;
  let s = createSession(freecellGame, { seed, seats: 1 });
  const visited = new Set([stateHash(s.state)]);
  let stopReason = "playing";
  for (let step = 0; step < maxMoves && s.status === "playing"; step++) {
    const view = freecellPlayerView(s.state);
    const hint = freecellHintFor(view);
    const move = hint?.move ?? null;
    if (!move) {
      stopReason = "no_hint";
      break;
    }
    const res = sessionApply(currentDef, s, 0, move.id, move.payload);
    if (res.rejected) {
      stopReason = `rejected:${res.rejected.code}`;
      break;
    }
    s = res.session;
    const h = stateHash(s.state);
    if (visited.has(h)) {
      stopReason = "cycle_detected";
      break;
    }
    visited.add(h);
  }
  const won = s.status === "ended" && foundationTotal(s.state) === 52;
  if (s.status === "playing" && stopReason === "playing") stopReason = "max_moves";
  if (won) stopReason = "won";
  const verify = doubleRunVerify(freecellGame, seed, undefined, 1, s);
  const fTotal = foundationTotal(s.state);
  return {
    session: s,
    won,
    moves: s.log.length,
    foundation_cards: fTotal,
    stop_reason: stopReason,
    record: buildReplayRecord({
      subgame: "freecell",
      seed,
      variant: "baseline",
      agentId: "parlour_hint_greedy_v1",
      session: s,
      verify,
      finalScore: won ? s.log.length : 1000 - fTotal,
      framesOrMoves: s.log.length,
      metricLabel: "moves",
      higherIsBetter: false,
      notes: `FreeCell seed ${seed} baseline greedy hintFor bot (${stopReason}, ${fTotal}/52 foundation cards, ${s.log.length} moves).`,
      extra: {
        solved: won,
        won,
        foundation_cards: fTotal,
        stop_reason: stopReason,
      },
    }),
  };
}

function runFreecellTas(seed, baseline) {
  const currentDef = freecellGame;
  const profiles = [
    { name: "default", weights: undefined, nodeBudget: 150000 },
    { name: "depth_8", weights: { foundation: 6, freeCell: 4, emptyColumn: 6, unturned: 1, burden: 2, depth: 8 }, nodeBudget: 150000 },
    { name: "depth_10", weights: { foundation: 6, freeCell: 4, emptyColumn: 6, unturned: 1, burden: 2, depth: 10 }, nodeBudget: 150000 },
    { name: "depth_14", weights: { foundation: 5, freeCell: 3, emptyColumn: 5, unturned: 1, burden: 1, depth: 14 }, nodeBudget: 150000 },
    { name: "found_heavy", weights: { foundation: 12, freeCell: 3, emptyColumn: 5, unturned: 2, burden: 2, depth: 6 }, nodeBudget: 150000 },
    { name: "burden_heavy", weights: { foundation: 6, freeCell: 5, emptyColumn: 7, unturned: 1, burden: 4, depth: 7 }, nodeBudget: 150000 },
    { name: "fast_min", weights: { foundation: 8, freeCell: 2, emptyColumn: 4, unturned: 1, burden: 1, depth: 12 }, nodeBudget: 150000 },
    { name: "wide_beam", weights: { foundation: 4, freeCell: 3, emptyColumn: 4, unturned: 1, burden: 2, depth: 16 }, nodeBudget: 150000 },
  ];
  const initSession = createSession(freecellGame, { seed, seats: 1 });
  let best = null;
  for (const prof of profiles) {
    const res = solveFreecell(initSession.state, {
      nodeBudget: prof.nodeBudget,
      maxDepth: 1000,
      weights: prof.weights,
    });
    if (res.outcome !== "solved") continue;
    let s = createSession(freecellGame, { seed, seats: 1 });
    let ok = true;
    for (const move of res.line) {
      const app = sessionApply(currentDef, s, 0, move.id, move.payload);
      if (app.rejected) {
        ok = false;
        break;
      }
      s = app.session;
    }
    const won = ok && s.status === "ended" && foundationTotal(s.state) === 52;
    if (!won) continue;
    if (!best || s.log.length < best.moves) {
      best = {
        profile: prof.name,
        nodes: res.nodes,
        session: s,
        moves: s.log.length,
      };
    }
  }
  if (!best) throw new Error(`FreeCell TAS failed to solve seed ${seed}`);
  const verify = doubleRunVerify(freecellGame, seed, undefined, 1, best.session);
  const fTotal = foundationTotal(best.session.state);
  return {
    session: best.session,
    won: true,
    moves: best.moves,
    profile: best.profile,
    nodes: best.nodes,
    record: buildReplayRecord({
      subgame: "freecell",
      seed,
      variant: "tas",
      agentId: `parlour_tas_solver_${best.profile}`,
      session: best.session,
      verify,
      finalScore: best.moves,
      framesOrMoves: best.moves,
      metricLabel: "moves",
      higherIsBetter: false,
      notes: `FreeCell seed ${seed} TAS multi-profile solver sweep (${best.profile}, ${best.nodes} nodes, ${best.moves} moves, 52/52 foundation).`,
      extra: {
        solved: true,
        won: true,
        foundation_cards: fTotal,
        solver_profile: best.profile,
        solver_nodes: best.nodes,
        baseline_delta: {
          baseline_won: baseline.won,
          baseline_moves: baseline.moves,
          baseline_foundation_cards: baseline.foundation_cards,
          tas_moves: best.moves,
          move_delta: best.moves - baseline.moves,
        },
      },
    }),
  };
}

// ---------- KLONDIKE (draw-1) ----------
function runKlondikeBaseline(seed, maxMoves = 400) {
  const currentDef = klondikeGame;
  const cfg = { drawCount: 1 };
  let s = createSession(klondikeGame, { seed, seats: 1, config: cfg });
  const visited = new Set([stateHash(s.state)]);
  let stopReason = "playing";
  for (let step = 0; step < maxMoves && s.status === "playing"; step++) {
    const view = klondikePlayerView(s.state);
    const hint = klondikeHintFor(view);
    const move = hint?.move ?? null;
    if (!move) {
      stopReason = "no_hint";
      break;
    }
    const res = sessionApply(currentDef, s, 0, move.id, move.payload);
    if (res.rejected) {
      stopReason = `rejected:${res.rejected.code}`;
      break;
    }
    s = res.session;
    const h = stateHash(s.state);
    if (visited.has(h)) {
      stopReason = "cycle_detected";
      break;
    }
    visited.add(h);
  }
  const won = s.status === "ended" && foundationTotal(s.state) === 52;
  if (s.status === "playing" && stopReason === "playing") stopReason = "max_moves";
  if (won) stopReason = "won";
  const verify = doubleRunVerify(klondikeGame, seed, cfg, 1, s);
  const fTotal = foundationTotal(s.state);
  return {
    session: s,
    won,
    moves: s.log.length,
    foundation_cards: fTotal,
    stop_reason: stopReason,
    record: buildReplayRecord({
      subgame: "klondike",
      seed,
      variant: "baseline",
      agentId: "parlour_hint_greedy_v1",
      session: s,
      verify,
      finalScore: won ? s.log.length : 1000 - fTotal,
      framesOrMoves: s.log.length,
      metricLabel: "moves",
      higherIsBetter: false,
      notes: `Klondike draw-1 seed ${seed} baseline greedy hintFor bot (${stopReason}, ${fTotal}/52 foundation cards, ${s.log.length} moves).`,
      extra: {
        solved: won,
        won,
        draw_count: 1,
        foundation_cards: fTotal,
        stop_reason: stopReason,
      },
    }),
  };
}

function runKlondikeTas(seed, baseline) {
  const currentDef = klondikeGame;
  const cfg = { drawCount: 1 };
  const profiles = [
    { name: "default", weights: undefined, nodeBudget: 150000 },
    { name: "depth_8", weights: { foundation: 6, hidden: 12, emptyColumn: 5, unturned: 1, depth: 8 }, nodeBudget: 150000 },
    { name: "depth_10", weights: { foundation: 6, hidden: 10, emptyColumn: 4, unturned: 1, depth: 10 }, nodeBudget: 150000 },
    { name: "found_heavy", weights: { foundation: 12, hidden: 12, emptyColumn: 5, unturned: 1, depth: 6 }, nodeBudget: 150000 },
    { name: "hidden_heavy", weights: { foundation: 6, hidden: 18, emptyColumn: 6, unturned: 1, depth: 6 }, nodeBudget: 150000 },
    { name: "min_moves", weights: { foundation: 8, hidden: 8, emptyColumn: 3, unturned: 1, depth: 11 }, nodeBudget: 150000 },
    { name: "balanced_fast", weights: { foundation: 7, hidden: 14, emptyColumn: 4, unturned: 2, depth: 7 }, nodeBudget: 150000 },
    { name: "deep_cut", weights: { foundation: 5, hidden: 10, emptyColumn: 4, unturned: 1, depth: 5 }, nodeBudget: 150000 },
    { name: "depth_15", weights: { foundation: 6, hidden: 8, emptyColumn: 3, unturned: 1, depth: 15 }, nodeBudget: 150000 },
    { name: "depth_20", weights: { foundation: 8, hidden: 8, emptyColumn: 3, unturned: 1, depth: 20 }, nodeBudget: 150000 },
    { name: "depth_25", weights: { foundation: 10, hidden: 10, emptyColumn: 4, unturned: 1, depth: 25 }, nodeBudget: 150000 },
    { name: "min_short", weights: { foundation: 14, hidden: 10, emptyColumn: 4, unturned: 1, depth: 18 }, nodeBudget: 150000 },
  ];
  const initSession = createSession(klondikeGame, { seed, seats: 1, config: cfg });
  let best = baseline.won ? { profile: "hint_greedy_seed", nodes: 0, session: baseline.session, moves: baseline.moves } : null;
  for (const prof of profiles) {
    const res = solveKlondike(initSession.state, {
      drawCount: 1,
      nodeBudget: prof.nodeBudget,
      maxDepth: 1500,
      weights: prof.weights,
    });
    if (res.outcome !== "solved") continue;
    let s = createSession(klondikeGame, { seed, seats: 1, config: cfg });
    let ok = true;
    for (const move of res.line) {
      const app = sessionApply(currentDef, s, 0, move.id, move.payload);
      if (app.rejected) {
        ok = false;
        break;
      }
      s = app.session;
    }
    const won = ok && s.status === "ended" && foundationTotal(s.state) === 52;
    if (!won) continue;
    if (!best || s.log.length < best.moves) {
      best = {
        profile: prof.name,
        nodes: res.nodes,
        session: s,
        moves: s.log.length,
      };
    }
  }
  if (!best) throw new Error(`Klondike TAS failed to solve seed ${seed}`);
  const verify = doubleRunVerify(klondikeGame, seed, cfg, 1, best.session);
  const fTotal = foundationTotal(best.session.state);
  return {
    session: best.session,
    won: true,
    moves: best.moves,
    profile: best.profile,
    nodes: best.nodes,
    record: buildReplayRecord({
      subgame: "klondike",
      seed,
      variant: "tas",
      agentId: `parlour_tas_solver_${best.profile}`,
      session: best.session,
      verify,
      finalScore: best.moves,
      framesOrMoves: best.moves,
      metricLabel: "moves",
      higherIsBetter: false,
      notes: `Klondike draw-1 seed ${seed} TAS multi-profile solver sweep (${best.profile}, ${best.nodes} nodes, ${best.moves} moves, 52/52 foundation).`,
      extra: {
        solved: true,
        won: true,
        draw_count: 1,
        foundation_cards: fTotal,
        solver_profile: best.profile,
        solver_nodes: best.nodes,
        baseline_delta: {
          baseline_won: baseline.won,
          baseline_moves: baseline.moves,
          baseline_foundation_cards: baseline.foundation_cards,
          tas_moves: best.moves,
          move_delta: best.moves - baseline.moves,
        },
      },
    }),
  };
}

// ---------- CRIBBAGE (vs fixed medium bot opponent) ----------
const FULL_DECK = FREECELL_DECK.cardIds;

function cribThrowHeuristic(cards, ownCrib) {
  const [c1, c2] = cards;
  const r1 = cribbageRankOf(c1);
  const r2 = cribbageRankOf(c2);
  const v1 = cribbageCardValue(c1);
  const v2 = cribbageCardValue(c2);
  let val = 0;
  if (r1 === r2) val += 2.6;
  if (v1 + v2 === 15) val += 2.5;
  if (Math.abs(r1 - r2) === 1) val += 1.2;
  if (Math.abs(r1 - r2) === 2) val += 0.6;
  if (v1 === 5 || v2 === 5) val += 1.9;
  if (cribbageSuitOf(c1) === cribbageSuitOf(c2)) val += 0.4;
  return ownCrib ? val : -val;
}

function makeTasCribbageBot(cw = 0.5, pw = 3.0) {
  return {
    id: `parlour_cribbage_tas_exact_ev_cw${cw}_pw${pw}`,
    label: "TAS Exact-EV",
    chooseMove(state, seat, legal) {
      const claim = legal.find((m) => m.id === "claim");
      if (claim) return claim;
      const steal = legal.find((m) => m.id === "steal");
      if (steal) return steal;

      const discards = legal.filter((m) => m.id === "crib.discard");
      if (discards.length > 0) {
        const hand = state.hands[seat] || [];
        const handSet = new Set(hand);
        const unseen = FULL_DECK.filter((c) => !handSet.has(c));
        const ownCrib = seat === state.dealer;
        let best = null;
        for (const m of discards) {
          const drop = m.payload.cards;
          const keep = hand.filter((c) => !drop.includes(c));
          let sum = 0;
          for (const starter of unseen) {
            sum += cribbageScoreShow(keep, starter, false).total;
          }
          const avgKeep = sum / unseen.length;
          const cribEv = cw * cribThrowHeuristic(drop, ownCrib);
          const total = avgKeep + cribEv;
          if (!best || total > best.total) best = { move: m, total };
        }
        return best.move;
      }

      const plays = legal.filter((m) => m.id === "playCard");
      if (plays.length > 0) {
        const pile = state.pegging?.pile || [];
        const currentCount = pile.reduce((a, c) => a + cribbageCardValue(c), 0);
        const hand = state.hands[seat] || [];
        let best = null;
        for (const m of plays) {
          const card = m.payload.card;
          const v = cribbageCardValue(card);
          const r = cribbageRankOf(card);
          const newCount = currentCount + v;
          const peg = cribbagePegPlayScore(pile, card).points;
          let score = peg * pw;
          // Trap avoidance & positional control
          if (newCount === 15 || newCount === 31) score += 2.0;
          if (newCount === 5) score -= 2.4;
          if (newCount === 21) score -= 2.6;
          if (newCount === 10 || newCount === 11) score -= 1.2;
          if (pile.length === 0) {
            // Opening lead: avoid 5 and 10 if possible, favor low cards and pairs
            if (v === 5) score -= 3.0;
            else if (v <= 4) score += 1.4;
            const pairCount = hand.filter((c) => cribbageRankOf(c) === r).length;
            if (pairCount >= 2 && v !== 5) score += 1.0;
          }
          if (newCount > 21 && newCount < 31) score += 0.6;
          // Deterministic tie-breaker: prefer keeping higher/lower flexibility
          score += v * 0.01;
          if (!best || score > best.score) best = { move: m, score };
        }
        return best.move;
      }

      return legal[0] ?? null;
    },
  };
}

function runCribbageMatch(seed, variant, playerBot, oppBot) {
  const cribDef = createCribbageDef();
  let s = createSession(cribDef, { seed, seats: 2 });
  const rngPlayer = makeRng(seed).fork("tas-p0");
  const rngOpp = makeRng(seed).fork("fixed-opp-p1");
  let steps = 0;
  while (s.status === "playing" && steps < 2000) {
    const candidates = (s.phase.actors && s.phase.actors.length > 0) ? s.phase.actors : (s.phase.actor !== null ? [s.phase.actor] : []);
    let actor = null;
    let legal = [];
    for (const c of candidates) {
      const lm = cribDef.flow.legalMovesFor(s.state, s.phase, c);
      if (lm && lm.length > 0) { actor = c; legal = lm; break; }
    }
    if (!legal || legal.length === 0) break;
    const move =
      actor === 0
        ? playerBot.chooseMove(s.state, 0, legal, rngPlayer.fork(`m:${steps}`))
        : oppBot.chooseMove(s.state, 1, legal, rngOpp.fork(`m:${steps}`));
    if (!move) break;
    const res = sessionApply(cribDef, s, actor, move.id, move.payload);
    if (res.rejected) {
      throw new Error(`Cribbage rejected move ${move.id} at step ${steps}: ${res.rejected.code}`);
    }
    s = res.session;
    steps++;
  }
  const scores = s.state.outcome?.finalTotals || s.state.totals || [0, 0];
  const margin = scores[0] - scores[1];
  const won = scores[0] >= CRIBBAGE_TARGET_SCORE && scores[0] > scores[1];
  const verify = doubleRunVerify(cribDef, seed, undefined, 2, s);
  return {
    session: s,
    scores,
    margin,
    won,
    moves: s.log.length,
    record: buildReplayRecord({
      subgame: "cribbage",
      seed,
      variant,
      agentId: playerBot.id,
      session: s,
      verify,
      finalScore: margin,
      framesOrMoves: s.log.length,
      metricLabel: "point_margin",
      higherIsBetter: true,
      notes: `Cribbage seed ${seed} ${variant} (${playerBot.id}) vs fixed medium bot: ${scores[0]}-${scores[1]} (margin ${margin >= 0 ? "+" : ""}${margin}, ${s.log.length} moves).`,
      extra: {
        solved: won,
        won,
        seat0_score: scores[0],
        seat1_score: scores[1],
        point_margin: margin,
        opponent: "cribbage-medium",
      },
    }),
  };
}

// ---------- MAIN ----------
const summary = {
  game_id: GAME_ID,
  commit_sha: COMMIT_SHA,
  verified_at: VERIFIED_AT,
  runs: [],
};

const SEEDS = [42, 99];

console.log("=== FREECELL ===");
for (const seed of SEEDS) {
  const base = runFreecellBaseline(seed);
  const tas = runFreecellTas(seed, base);
  for (const r of [base.record, tas.record]) {
    const outPath = path.join(OUT_DIR, `${GAME_ID}_${r.level_id}.json`);
    fs.writeFileSync(outPath, JSON.stringify(r, null, 2));
    summary.runs.push({ file: path.basename(outPath), level_id: r.level_id, final_score: r.final_score, frames_or_moves: r.frames_or_moves, metric_label: r.metric_label, higher_is_better: r.higher_is_better, won: r.extra.won, determinism_hash: r.determinism_hash });
  }
  console.log(`freecell s${seed}: base=${base.moves}m (won=${base.won}, ${base.foundation_cards}/52, ${base.stop_reason}) | tas=${tas.moves}m (won=true, prof=${tas.profile}, delta=${tas.moves - base.moves})`);
}

console.log("=== KLONDIKE (draw-1) ===");
for (const seed of SEEDS) {
  const base = runKlondikeBaseline(seed);
  const tas = runKlondikeTas(seed, base);
  for (const r of [base.record, tas.record]) {
    const outPath = path.join(OUT_DIR, `${GAME_ID}_${r.level_id}.json`);
    fs.writeFileSync(outPath, JSON.stringify(r, null, 2));
    summary.runs.push({ file: path.basename(outPath), level_id: r.level_id, final_score: r.final_score, frames_or_moves: r.frames_or_moves, metric_label: r.metric_label, higher_is_better: r.higher_is_better, won: r.extra.won, determinism_hash: r.determinism_hash });
  }
  console.log(`klondike s${seed}: base=${base.moves}m (won=${base.won}, ${base.foundation_cards}/52, ${base.stop_reason}) | tas=${tas.moves}m (won=true, prof=${tas.profile}, delta=${tas.moves - base.moves})`);
}

console.log("=== CRIBBAGE ===");
for (const seed of SEEDS) {
  const opp = cribbageMakeMediumBot(CRIBBAGE_MEDIUM_PARAMS);
  const base = runCribbageMatch(seed, "baseline", cribbageMakeEasyBot(CRIBBAGE_EASY_PARAMS), opp);
  let tas = null;
  for (const cw of [0.5, 1.0, 1.5, 2.0]) {
    const cand = runCribbageMatch(seed, "tas", makeTasCribbageBot(cw, 3.0), opp);
    if (!tas || cand.margin > tas.margin) tas = cand;
  }
  tas.record.extra.baseline_delta = {
    baseline_margin: base.margin,
    baseline_scores: base.scores,
    tas_margin: tas.margin,
    tas_scores: tas.scores,
    margin_delta: tas.margin - base.margin,
  };
  for (const r of [base.record, tas.record]) {
    const outPath = path.join(OUT_DIR, `${GAME_ID}_${r.level_id}.json`);
    fs.writeFileSync(outPath, JSON.stringify(r, null, 2));
    summary.runs.push({ file: path.basename(outPath), level_id: r.level_id, final_score: r.final_score, frames_or_moves: r.frames_or_moves, metric_label: r.metric_label, higher_is_better: r.higher_is_better, won: r.extra.won, determinism_hash: r.determinism_hash });
  }
  console.log(`cribbage s${seed}: base=${base.scores[0]}-${base.scores[1]} (margin=${base.margin}, won=${base.won}) | tas=${tas.scores[0]}-${tas.scores[1]} (margin=${tas.margin}, won=${tas.won}, delta=${tas.margin - base.margin})`);
}

fs.writeFileSync("/tmp/parlour-adapter-work/summary.json", JSON.stringify(summary, null, 2));
console.log("ALL 12 RUNS GENERATED & DOUBLE-RUN VERIFIED.");
