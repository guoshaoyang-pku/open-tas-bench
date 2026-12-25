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
  FREECELL_DECK,
  createCribbageDef,
  cribbagePegPlayScore,
  cribbageScoreShow,
  cribbageCardValue,
  cribbageRankOf,
  cribbageSuitOf,
  cribbageMakeMediumBot,
  CRIBBAGE_MEDIUM_PARAMS,
  CRIBBAGE_TARGET_SCORE,
  heartsGame,
  heartsAdjustedHandPoints,
  heartsCardPoints,
  heartsIsHeart,
  heartsSuitOfCard,
  heartsEasyBot,
  heartsMediumBot,
  HEARTS_QUEEN_SPADES,
  createGinMatchDef,
  ginBestPartition,
  ginDeadwoodOf,
  ginPipValue,
  ginRankOf,
  ginSuitOf,
  GIN_MATCH_TARGET,
  GIN_KNOCK_CAP,
  ginMakeEasyBot,
  ginMakeMediumBot,
  GIN_EASY_PARAMS,
  GIN_MEDIUM_PARAMS,
} from "./core_expand.mjs";

const GAME_ID = "ext_js_parlour";
const COMMIT_SHA = "e0e38e96";
const VERIFIED_AT = new Date().toISOString();
const OUT_DIR = process.argv[2] || "/tmp/parlour-adapter-work/runs_expand";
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
  fileSuffix,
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
  const levelId = `${subgame}_s${seed}_${fileSuffix || variant}`;
  const detHash = sha256Hex(
    canonicalJson({
      game_id: GAME_ID,
      subgame,
      commit_sha: COMMIT_SHA,
      rng_seed: seed,
      variant: fileSuffix || variant,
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
    level_id: levelId,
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
      variant: fileSuffix || variant,
      state_hash: verify.state_hash,
      actions_sha256: verify.actions_sha256,
      ...extra,
    },
  };
}

// ---------- 1. CRIBBAGE SEED 99 V2 (Asymmetric exact-EV discard + pegging) ----------
const FULL_DECK = FREECELL_DECK.cardIds;
const keepCache = new Map();

function evalExactCribEv(drop, ownCrib) {
  const [c1, c2] = drop;
  const r1 = cribbageRankOf(c1);
  const r2 = cribbageRankOf(c2);
  const v1 = cribbageCardValue(c1);
  const v2 = cribbageCardValue(c2);
  let ev = 0;
  if (r1 === r2) ev += 2.65;
  if (v1 + v2 === 15) ev += 2.45;
  if (Math.abs(r1 - r2) === 1) ev += 1.25;
  if (Math.abs(r1 - r2) === 2) ev += 0.65;
  if (v1 === 5) ev += 1.65;
  if (v2 === 5) ev += 1.65;
  if (cribbageSuitOf(c1) === cribbageSuitOf(c2)) ev += 0.35;
  if ((r1 === 2 && r2 === 3) || (r1 === 3 && r2 === 2)) ev += 0.5;
  if ((r1 === 7 && r2 === 8) || (r1 === 8 && r2 === 7)) ev += 0.4;
  return ownCrib ? ev : -ev;
}

function avgKeepScore(keep, unseen) {
  const key = keep.slice().sort().join(",");
  let v = keepCache.get(key);
  if (v !== undefined) return v;
  let sum = 0;
  for (const starter of unseen) {
    sum += cribbageScoreShow(keep, starter, false).total;
  }
  v = sum / unseen.length;
  keepCache.set(key, v);
  return v;
}

function runCribbageV2Match(seed, p) {
  const cribDef = createCribbageDef();
  const opp = cribbageMakeMediumBot(CRIBBAGE_MEDIUM_PARAMS);
  let s = createSession(cribDef, { seed, seats: 2 });
  const rngOpp = makeRng(seed).fork("fixed-opp-p1");
  let steps = 0;
  while (s.status === "playing" && steps < 2000) {
    const candidates = s.phase.actors?.length ? s.phase.actors : s.phase.actor !== null ? [s.phase.actor] : [];
    let actor = null;
    let legal = [];
    for (const c of candidates) {
      const lm = cribDef.flow.legalMovesFor(s.state, s.phase, c);
      if (lm && lm.length > 0) {
        actor = c;
        legal = lm;
        break;
      }
    }
    if (!legal || legal.length === 0) break;
    let move;
    if (actor === 1) {
      move = opp.chooseMove(s.state, 1, legal, rngOpp.fork(`m:${steps}`));
    } else {
      const claim = legal.find((m) => m.id === "claim");
      const steal = legal.find((m) => m.id === "steal");
      if (claim) move = claim;
      else if (steal) move = steal;
      else {
        const discards = legal.filter((m) => m.id === "crib.discard");
        if (discards.length > 0) {
          const hand = s.state.hands[0] || [];
          const handSet = new Set(hand);
          const unseen = FULL_DECK.filter((c) => !handSet.has(c));
          const ownCrib = s.state.dealer === 0;
          let best = null;
          for (const m of discards) {
            const drop = m.payload.cards;
            const keep = hand.filter((c) => !drop.includes(c));
            const avgKeep = avgKeepScore(keep, unseen);
            const cw = ownCrib ? p.cwOwn : p.cwOpp;
            const total = avgKeep + cw * evalExactCribEv(drop, ownCrib);
            if (!best || total > best.total) best = { move: m, total };
          }
          move = best.move;
        } else {
          const plays = legal.filter((m) => m.id === "playCard");
          if (plays.length > 0) {
            const pile = s.state.pegging?.pile || [];
            const currentCount = pile.reduce((a, c) => a + cribbageCardValue(c), 0);
            const hand = s.state.hands[0] || [];
            const seenSet = new Set([...hand, ...pile, ...(s.state.pegging?.played || [])]);
            if (s.state.starter != null) seenSet.add(s.state.starter);
            const unseen = FULL_DECK.filter((c) => !seenSet.has(c));
            let best = null;
            for (const m of plays) {
              const card = m.payload.card;
              const v = cribbageCardValue(card);
              const r = cribbageRankOf(card);
              const newCount = currentCount + v;
              const peg = cribbagePegPlayScore(pile, card).points;
              const newPile = [...pile, card];
              let oppSum = 0;
              let oppPlayable = 0;
              if (p.oppW > 0) {
                for (let i = 0; i < unseen.length; i++) {
                  const oc = unseen[i];
                  if (newCount + cribbageCardValue(oc) <= 31) {
                    oppPlayable++;
                    oppSum += cribbagePegPlayScore(newPile, oc).points;
                  }
                }
              }
              const expOppPeg = oppPlayable > 0 ? oppSum / oppPlayable : -p.goBonus;
              let score = peg * p.pw - expOppPeg * p.oppW;
              if (newCount === 31) score += p.b31;
              if (newCount === 5) score -= p.pen5;
              if (newCount === 21) score -= p.pen21;
              if (pile.length === 0) {
                if (v === 5) score -= p.lead5Pen;
                else if (v <= 4) score += p.leadLow;
                const pairCount = hand.filter((c) => cribbageRankOf(c) === r).length;
                if (pairCount >= 2 && v !== 5) score += p.leadPair;
              }
              score += v * p.vTie;
              if (!best || score > best.score) best = { move: m, score };
            }
            move = best.move;
          } else {
            move = legal[0];
          }
        }
      }
    }
    const res = sessionApply(cribDef, s, actor, move.id, move.payload);
    if (res.rejected) throw new Error(`Cribbage rejected ${move.id}: ${res.rejected.code}`);
    s = res.session;
    steps++;
  }
  const scores = s.state.outcome?.finalTotals || s.state.totals || [0, 0];
  const margin = scores[0] - scores[1];
  const won = scores[0] >= CRIBBAGE_TARGET_SCORE && scores[0] > scores[1];
  const verify = doubleRunVerify(cribDef, seed, undefined, 2, s);
  return { session: s, scores, margin, won, moves: s.log.length, verify, params: p };
}

function tuneCribbageS99() {
  let best = null;
  for (const cwOwn of [0.6, 1.0, 1.4]) {
    for (const cwOpp of [1.2, 1.8, 2.2, 2.6]) {
      for (const pw of [1.0, 2.0, 3.0]) {
        for (const oppW of [0.0, 0.8, 1.6]) {
          const p = { cwOwn, cwOpp, pw, oppW, goBonus: 1.0, b31: 1.0, lead5Pen: 2.0, leadLow: 0.8, leadPair: 0.8, pen5: 1.5, pen21: 1.5, vTie: 0.01 };
          const cand = runCribbageV2Match(99, p);
          if (!best || cand.margin > best.margin) best = cand;
        }
      }
    }
  }
  const p = best.params;
  const agentId = `parlour_cribbage_tas_asym_ev_v2_cwo${p.cwOwn}_cwd${p.cwOpp}_pw${p.pw}_ow${p.oppW}`;
  return {
    ...best,
    record: buildReplayRecord({
      subgame: "cribbage",
      seed: 99,
      variant: "tas",
      fileSuffix: "tas_v2",
      agentId,
      session: best.session,
      verify: best.verify,
      finalScore: best.margin,
      framesOrMoves: best.moves,
      metricLabel: "point_margin",
      higherIsBetter: true,
      notes: `Cribbage seed 99 tas_v2 (${agentId}) vs fixed medium bot: ${best.scores[0]}-${best.scores[1]} (margin ${best.margin >= 0 ? "+" : ""}${best.margin}, ${best.moves} moves; flipped from v1 TAS 110-122 margin -12, delta +${best.margin - (-12)}).`,
      extra: {
        solved: best.won,
        won: best.won,
        seat0_score: best.scores[0],
        seat1_score: best.scores[1],
        point_margin: best.margin,
        opponent: "cribbage-medium",
        tuning_params: p,
        baseline_delta: {
          baseline_margin: -3,
          baseline_scores: [118, 121],
          v1_tas_margin: -12,
          v1_tas_scores: [110, 122],
          v2_tas_margin: best.margin,
          v2_tas_scores: best.scores,
          delta_vs_baseline: best.margin - (-3),
          delta_vs_v1_tas: best.margin - (-12),
        },
      },
    }),
  };
}

// ---------- 2. HEARTS (1-hand 4p trick-taking, lower penalty points is better) ----------
function heartsRank(card) {
  return Number(card.slice(1));
}

function advanceOpponentsHearts(s, rngs, startSteps) {
  let steps = startSteps;
  while (s.status === "playing" && steps < 400) {
    const candidates = s.phase.actors?.length ? s.phase.actors : s.phase.actor !== null ? [s.phase.actor] : [];
    // If seat 0 can act, stop and return control
    const lm0 = candidates.includes(0) ? heartsGame.flow.legalMovesFor(s.state, s.phase, 0) : [];
    if (lm0 && lm0.length > 0) return { session: s, steps, legal0: lm0 };
    let actor = null;
    let legal = [];
    for (const c of candidates) {
      if (c === 0) continue;
      const lm = heartsGame.flow.legalMovesFor(s.state, s.phase, c);
      if (lm && lm.length > 0) {
        actor = c;
        legal = lm;
        break;
      }
    }
    if (!legal || legal.length === 0) break;
    let move = heartsMediumBot.chooseMove(s.state, actor, legal, rngs[actor].fork(`m:${steps}`));
    if (!move) move = legal[0];
    const res = sessionApply(heartsGame, s, actor, move.id, move.payload);
    if (res.rejected) throw new Error(`Hearts opp rejected ${move.id}: ${res.rejected.code}`);
    s = res.session;
    steps++;
  }
  return { session: s, steps, legal0: [] };
}

function runHeartsBaseline(seed) {
  const cfg = { passDirection: "left" };
  let s = createSession(heartsGame, { seed, seats: 4, config: cfg });
  const rngs = [0, 1, 2, 3].map((i) => makeRng(seed).fork(`h-${i}`));
  let steps = 0;
  while (s.status === "playing" && steps < 400) {
    const candidates = s.phase.actors?.length ? s.phase.actors : s.phase.actor !== null ? [s.phase.actor] : [];
    let actor = null;
    let legal = [];
    for (const c of candidates) {
      const lm = heartsGame.flow.legalMovesFor(s.state, s.phase, c);
      if (lm && lm.length > 0) {
        actor = c;
        legal = lm;
        break;
      }
    }
    if (!legal || legal.length === 0) break;
    const bot = actor === 0 ? heartsEasyBot : heartsMediumBot;
    let move = bot.chooseMove(s.state, actor, legal, rngs[actor].fork(`m:${steps}`));
    if (!move) move = legal[0];
    const res = sessionApply(heartsGame, s, actor, move.id, move.payload);
    if (res.rejected) throw new Error(`Hearts rejected ${move.id}: ${res.rejected.code}`);
    s = res.session;
    steps++;
  }
  const pts = heartsAdjustedHandPoints(s.state.taken, { jackDiamonds: false }).points;
  const p0 = pts[0];
  const won = p0 === Math.min(...pts);
  const verify = doubleRunVerify(heartsGame, seed, cfg, 4, s);
  return {
    session: s,
    pts,
    p0,
    won,
    moves: s.log.length,
    record: buildReplayRecord({
      subgame: "hearts",
      seed,
      variant: "baseline",
      agentId: "parlour_hearts_easy_v1",
      session: s,
      verify,
      finalScore: p0,
      framesOrMoves: s.log.length,
      metricLabel: "penalty_points",
      higherIsBetter: false,
      notes: `Hearts seed ${seed} baseline (easyBot vs 3x mediumBot): ${p0} penalty pts (all seats: [${pts.join(",")}]).`,
      extra: {
        solved: won,
        won,
        seat0_points: p0,
        all_points: pts,
        pass_direction: "left",
        opponents: "3x hearts-medium",
      },
    }),
  };
}

function choosePassMove(hand, profile) {
  // Rank cards to dump: Q♠ highest, high spades, high hearts, then high cards in shortest suit
  const suitCounts = { C: 0, D: 0, S: 0, H: 0 };
  for (const c of hand) suitCounts[heartsSuitOfCard(c)]++;
  const scored = hand.map((c) => {
    const suit = heartsSuitOfCard(c);
    const rank = heartsRank(c);
    let score = rank;
    if (c === HEARTS_QUEEN_SPADES) score += profile.qSpade;
    if (suit === "S" && rank >= 12) score += profile.highSpade;
    if (heartsIsHeart(c)) score += profile.heart;
    if (suitCounts[suit] <= 2 && suit !== "C") score += profile.shortVoid;
    if (suit === "C" && rank === 2) score -= 50;
    return { c, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 3).map((x) => x.c).sort();
}

function runHeartsTasPolicy(seed, profile, passCardsOverride = null) {
  const cfg = { passDirection: "left" };
  let s = createSession(heartsGame, { seed, seats: 4, config: cfg });
  const rngs = [0, 1, 2, 3].map((i) => makeRng(seed).fork(`h-${i}`));
  let steps = 0;
  while (s.status === "playing" && steps < 400) {
    const stepRes = advanceOpponentsHearts(s, rngs, steps);
    s = stepRes.session;
    steps = stepRes.steps;
    const legal0 = stepRes.legal0;
    if (!legal0 || legal0.length === 0) break;

    let move;
    const passMove = legal0.find((m) => m.id === "pass");
    if (passMove) {
      const cards = passCardsOverride || choosePassMove(s.state.hands[0], profile);
      move = { id: "pass", payload: { cards } };
    } else {
      const trick = s.state.trick?.plays || [];
      const leadSuit = trick.length > 0 ? heartsSuitOfCard(trick[0].card) : null;
      const trickPtsNow = trick.reduce((a, t) => a + heartsCardPoints(t.card, { jackDiamonds: false }), 0);
      const maxLeadRank = leadSuit
        ? Math.max(...trick.filter((t) => heartsSuitOfCard(t.card) === leadSuit).map((t) => heartsRank(t.card)))
        : -1;
      const plays = legal0.filter((m) => m.id === "playCard");
      let best = null;
      for (const m of plays) {
        const c = m.payload.card;
        const suit = heartsSuitOfCard(c);
        const rank = heartsRank(c);
        let val = 0;
        if (!leadSuit) {
          // Leading: prefer low safe cards, avoid hearts/Q♠ unless forced
          val = -rank * profile.leadHighPen;
          if (heartsIsHeart(c)) val -= profile.leadHeartPen;
          if (c === HEARTS_QUEEN_SPADES) val -= 200;
          if (suit === "S" && rank >= 12) val -= profile.leadHighSpadePen;
        } else if (suit === leadSuit) {
          const winsSoFar = rank > maxLeadRank;
          if (!winsSoFar) {
            // Ducking: play highest card that still loses!
            val = 50 + rank * 2;
          } else {
            // Forced above: avoid taking penalty points, dump lower or high depending on last player
            const isLast = trick.length === 3;
            if (isLast && trickPtsNow === 0) val = 40 + rank;
            else val = -trickPtsNow * profile.takePtsPen - rank * profile.overRankPen;
            if (c === HEARTS_QUEEN_SPADES) val -= 300;
          }
        } else {
          // Void slough: dump Q♠, then high hearts, then high spades, then highest card
          if (c === HEARTS_QUEEN_SPADES) val = 500;
          else if (heartsIsHeart(c)) val = 200 + rank * 5;
          else if (suit === "S" && rank >= 12) val = 150 + rank * 4;
          else val = rank * 3;
        }
        if (!best || val > best.val) best = { m, val };
      }
      move = best ? best.m : legal0[0];
    }

    const res = sessionApply(heartsGame, s, 0, move.id, move.payload);
    if (res.rejected) throw new Error(`Hearts TAS rejected ${move.id}: ${res.rejected.code}`);
    s = res.session;
    steps++;
  }
  const pts = heartsAdjustedHandPoints(s.state.taken, { jackDiamonds: false }).points;
  return { session: s, pts, p0: pts[0], won: pts[0] === Math.min(...pts), moves: s.log.length };
}

function runHeartsTas(seed, baseline) {
  const passProfiles = [
    { name: "q_heavy", qSpade: 100, highSpade: 40, heart: 12, shortVoid: 10, leadHighPen: 1.5, leadHeartPen: 25, leadHighSpadePen: 18, takePtsPen: 8, overRankPen: 1.0 },
    { name: "void_hunter", qSpade: 100, highSpade: 30, heart: 15, shortVoid: 25, leadHighPen: 2.0, leadHeartPen: 30, leadHighSpadePen: 20, takePtsPen: 10, overRankPen: 1.5 },
    { name: "safe_duck", qSpade: 90, highSpade: 50, heart: 20, shortVoid: 5, leadHighPen: 2.5, leadHeartPen: 35, leadHighSpadePen: 25, takePtsPen: 12, overRankPen: 2.0 },
    { name: "low_lead", qSpade: 80, highSpade: 25, heart: 8, shortVoid: 18, leadHighPen: 3.0, leadHeartPen: 20, leadHighSpadePen: 15, takePtsPen: 9, overRankPen: 0.8 },
    { name: "hearts_dump", qSpade: 100, highSpade: 15, heart: 35, shortVoid: 8, leadHighPen: 1.8, leadHeartPen: 40, leadHighSpadePen: 15, takePtsPen: 11, overRankPen: 1.2 },
    { name: "spade_clear", qSpade: 120, highSpade: 60, heart: 10, shortVoid: 12, leadHighPen: 2.0, leadHeartPen: 25, leadHighSpadePen: 30, takePtsPen: 10, overRankPen: 1.0 },
  ];
  // Also evaluate top 20 distinct 3-card pass combinations (from highest-ranked cards) with best trick profile
  const initS = createSession(heartsGame, { seed, seats: 4, config: { passDirection: "left" } });
  const hand0 = initS.state.hands[0];
  let best = null;
  let bestName = "";
  for (const prof of passProfiles) {
    const r = runHeartsTasPolicy(seed, prof);
    if (!best || r.p0 < best.p0 || (r.p0 === best.p0 && r.won && !best.won)) {
      best = r;
      bestName = prof.name;
    }
  }
  // 1-pass exhaustive search over top-9 risky cards C(9,3) = 84 combos for true TAS optimality on this hand
  const ranked = hand0
    .slice()
    .sort((a, b) => {
      const sa = (a === HEARTS_QUEEN_SPADES ? 100 : 0) + (heartsIsHeart(a) ? 20 : 0) + heartsRank(a);
      const sb = (b === HEARTS_QUEEN_SPADES ? 100 : 0) + (heartsIsHeart(b) ? 20 : 0) + heartsRank(b);
      return sb - sa;
    })
    .slice(0, 9);
  const baseProf = passProfiles[0];
  for (let i = 0; i < ranked.length; i++) {
    for (let j = i + 1; j < ranked.length; j++) {
      for (let k = j + 1; k < ranked.length; k++) {
        const pass = [ranked[i], ranked[j], ranked[k]].sort();
        const r = runHeartsTasPolicy(seed, baseProf, pass);
        if (r.p0 < best.p0 || (r.p0 === best.p0 && r.won && !best.won)) {
          best = r;
          bestName = `pass_search_${pass.join("")}`;
        }
      }
    }
  }
  // Also do a fast 1-ply rollout optimization if p0 > 0: greedily pick playCard with lowest simulated final score
  if (best.p0 > 0) {
    const cfg = { passDirection: "left" };
    const passCards = bestName.startsWith("pass_search_")
      ? choosePassFromName(bestName, hand0)
      : choosePassMove(hand0, passProfiles.find((p) => p.name === bestName) || baseProf);
    function rolloutFrom(sState, rngsState, stepsNow) {
      let s = sState;
      const rngs = rngsState.map((r) => r);
      let st = stepsNow;
      while (s.status === "playing" && st < 400) {
        const stepRes = advanceOpponentsHearts(s, rngs, st);
        s = stepRes.session;
        st = stepRes.steps;
        if (!stepRes.legal0.length) break;
        const m = stepRes.legal0[0];
        const res = sessionApply(heartsGame, s, 0, m.id, m.payload);
        if (res.rejected) break;
        s = res.session;
        st++;
      }
      if (s.status !== "ended") return 26;
      return heartsAdjustedHandPoints(s.state.taken, { jackDiamonds: false }).points[0];
    }
    let s = createSession(heartsGame, { seed, seats: 4, config: cfg });
    const rngs = [0, 1, 2, 3].map((i) => makeRng(seed).fork(`h-${i}`));
    let steps = 0;
    while (s.status === "playing" && steps < 400) {
      const stepRes = advanceOpponentsHearts(s, rngs, steps);
      s = stepRes.session;
      steps = stepRes.steps;
      if (!stepRes.legal0.length) break;
      const passMove = stepRes.legal0.find((m) => m.id === "pass");
      let move;
      if (passMove) {
        move = { id: "pass", payload: { cards: passCards } };
      } else {
        let bestM = null;
        let bestPts = 999;
        for (const cand of stepRes.legal0) {
          const res = sessionApply(heartsGame, s, 0, cand.id, cand.payload);
          if (res.rejected) continue;
          const ptsAfter = rolloutFrom(res.session, rngs, steps + 1);
          if (ptsAfter < bestPts) {
            bestPts = ptsAfter;
            bestM = cand;
          }
        }
        move = bestM || stepRes.legal0[0];
      }
      const res = sessionApply(heartsGame, s, 0, move.id, move.payload);
      if (res.rejected) break;
      s = res.session;
      steps++;
    }
    if (s.status === "ended") {
      const pts = heartsAdjustedHandPoints(s.state.taken, { jackDiamonds: false }).points;
      if (pts[0] < best.p0 || (pts[0] === best.p0 && pts[0] === Math.min(...pts) && !best.won)) {
        best = { session: s, pts, p0: pts[0], won: pts[0] === Math.min(...pts), moves: s.log.length };
        bestName = "rollout_1ply_tas";
      }
    }
  }

  const verify = doubleRunVerify(heartsGame, seed, { passDirection: "left" }, 4, best.session);
  return {
    ...best,
    profile: bestName,
    record: buildReplayRecord({
      subgame: "hearts",
      seed,
      variant: "tas",
      agentId: `parlour_hearts_tas_${bestName}`,
      session: best.session,
      verify,
      finalScore: best.p0,
      framesOrMoves: best.moves,
      metricLabel: "penalty_points",
      higherIsBetter: false,
      notes: `Hearts seed ${seed} TAS (${bestName} vs 3x mediumBot): ${best.p0} penalty pts (all seats: [${best.pts.join(",")}], delta vs baseline: ${best.p0 - baseline.p0}).`,
      extra: {
        solved: best.won,
        won: best.won,
        seat0_points: best.p0,
        all_points: best.pts,
        pass_direction: "left",
        opponents: "3x hearts-medium",
        solver_profile: bestName,
        baseline_delta: {
          baseline_points: baseline.p0,
          baseline_won: baseline.won,
          tas_points: best.p0,
          tas_won: best.won,
          points_delta: best.p0 - baseline.p0,
        },
      },
    }),
  };
}

function choosePassFromName(name, hand) {
  const s = name.replace("pass_search_", "");
  const out = [];
  for (const c of hand) {
    if (s.includes(c)) out.push(c);
  }
  return out.length === 3 ? out.sort() : hand.slice(0, 3).sort();
}

// ---------- 3. GIN RUMMY (2-player full match to 100 pts) ----------
function makeTasGinBot(p) {
  return {
    id: `parlour_gin_tas_k${p.knockAt}_c${p.chaseGin ? 1 : 0}_pu${p.pickupGain}_pr${p.pairW}_rn${p.runW}`,
    chooseMove(handState, seat, legal) {
      if (legal.length === 1) return legal[0];
      const hand = handState.hands?.[seat] || [];
      const part = ginBestPartition(hand);
      const dw = part.deadwood;

      // Knocking decision
      const knockMove = legal.find((m) => m.id === "knock");
      if (knockMove) {
        if (dw === 0) return knockMove; // always gin!
        if (!p.chaseGin && dw <= p.knockAt) return knockMove;
        if (p.chaseGin && dw <= p.knockAt && dw <= 3) return knockMove;
        if (dw <= p.knockAt && handState.stock?.length <= 10) return knockMove;
      }

      // Draw decision: take discard only if it lowers deadwood enough or completes a meld
      const takeDiscard = legal.find((m) => m.id === "draw.discard");
      const drawStock = legal.find((m) => m.id === "draw.stock");
      if (takeDiscard && drawStock) {
        const up = handState.discard?.[handState.discard.length - 1];
        if (up) {
          const withUp = [...hand, up];
          const pUp = ginBestPartition(withUp);
          const meldsGain = pUp.melds.length - part.melds.length;
          // Evaluate best discard after taking upcard
          let bestDw = 999;
          for (let i = 0; i < withUp.length; i++) {
            const c = withUp[i];
            if (c === up) continue;
            const rem = withUp.filter((x) => x !== c);
            const pr = ginBestPartition(rem);
            if (pr.deadwood < bestDw) bestDw = pr.deadwood;
          }
          if (meldsGain > 0 || bestDw <= dw - p.pickupGain) return takeDiscard;
        }
        return drawStock;
      }

      // Option phase (first card)
      const optTake = legal.find((m) => m.id === "option.take");
      const optPass = legal.find((m) => m.id === "option.pass");
      if (optTake && optPass) {
        const up = handState.discard?.[handState.discard.length - 1];
        if (up) {
          const withUp = [...hand, up];
          const pUp = ginBestPartition(withUp);
          if (pUp.melds.length > part.melds.length) return optTake;
        }
        return optPass;
      }

      // Discard decision: minimize resulting deadwood minus pair/run synergy
      const discards = legal.filter((m) => m.id === "discard");
      if (discards.length > 0) {
        let best = null;
        for (const m of discards) {
          const c = m.payload.card;
          const rem = hand.filter((x) => x !== c);
          const pr = ginBestPartition(rem);
          const unm = pr.deadwoodCards;
          let synergy = 0;
          for (let i = 0; i < unm.length; i++) {
            for (let j = i + 1; j < unm.length; j++) {
              const a = unm[i];
              const b = unm[j];
              if (ginRankOf(a) === ginRankOf(b)) synergy += p.pairW;
              if (ginSuitOf(a) === ginSuitOf(b) && Math.abs(ginRankOf(a) - ginRankOf(b)) === 1) synergy += p.runW;
              if (ginSuitOf(a) === ginSuitOf(b) && Math.abs(ginRankOf(a) - ginRankOf(b)) === 2) synergy += p.runW * 0.4;
            }
          }
          const score = -pr.deadwood + synergy + ginPipValue(c) * 0.01;
          if (!best || score > best.score) best = { m, score };
        }
        return best.m;
      }

      return legal[0];
    },
  };
}

function runGinMatch(seed, variant, p0Bot, oppBot) {
  const def = createGinMatchDef();
  const cfg = { matchTarget: GIN_MATCH_TARGET };
  let s = createSession(def, { seed, seats: 2, config: cfg });
  const r0 = makeRng(seed).fork("p0");
  const r1 = makeRng(seed).fork("p1");
  let steps = 0;
  while (s.status === "playing" && steps < 4000) {
    const candidates = s.phase.actors?.length ? s.phase.actors : s.phase.actor !== null ? [s.phase.actor] : [];
    let actor = null;
    let legal = [];
    for (const c of candidates) {
      const lm = def.flow.legalMovesFor(s.state, s.phase, c);
      if (lm && lm.length > 0) {
        actor = c;
        legal = lm;
        break;
      }
    }
    if (!legal || legal.length === 0) break;
    let move;
    if (legal.length === 1) move = legal[0];
    else {
      move = actor === 0
        ? p0Bot.chooseMove(s.state.hand, 0, legal, r0.fork(`m:${steps}`))
        : oppBot.chooseMove(s.state.hand, 1, legal, r1.fork(`m:${steps}`));
      if (!move) move = legal[0];
    }
    const res = sessionApply(def, s, actor, move.id, move.payload);
    if (res.rejected) throw new Error(`Gin rejected ${move.id}: ${res.rejected.code}`);
    s = res.session;
    steps++;
  }
  const scores = s.state.scores || [0, 0];
  const margin = scores[0] - scores[1];
  const won = s.status === "ended" && scores[0] > scores[1];
  const verify = doubleRunVerify(def, seed, cfg, 2, s);
  return {
    session: s,
    scores,
    margin,
    won,
    moves: s.log.length,
    record: buildReplayRecord({
      subgame: "gin",
      seed,
      variant,
      agentId: p0Bot.id || "parlour_gin_bot",
      session: s,
      verify,
      finalScore: margin,
      framesOrMoves: s.log.length,
      metricLabel: "point_margin",
      higherIsBetter: true,
      notes: `Gin Rummy seed ${seed} ${variant} (${p0Bot.id}) vs fixed medium bot: ${scores[0]}-${scores[1]} (margin ${margin >= 0 ? "+" : ""}${margin}, ${s.log.length} moves).`,
      extra: {
        solved: won,
        won,
        seat0_score: scores[0],
        seat1_score: scores[1],
        point_margin: margin,
        match_target: GIN_MATCH_TARGET,
        opponent: "gin-medium",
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

function saveRun(record) {
  const outPath = path.join(OUT_DIR, `${GAME_ID}_${record.level_id}.json`);
  fs.writeFileSync(outPath, JSON.stringify(record, null, 2));
  summary.runs.push({
    file: path.basename(outPath),
    level_id: record.level_id,
    final_score: record.final_score,
    frames_or_moves: record.frames_or_moves,
    metric_label: record.metric_label,
    higher_is_better: record.higher_is_better,
    won: record.extra.won,
    determinism_hash: record.determinism_hash,
    actions_sha256: record.extra.actions_sha256,
  });
  return outPath;
}

console.log("=== CRIBBAGE S99 V2 ===");
const crib99 = tuneCribbageS99();
saveRun(crib99.record);
console.log(`cribbage s99 tas_v2: ${crib99.scores[0]}-${crib99.scores[1]} (margin=${crib99.margin >= 0 ? "+" : ""}${crib99.margin}, won=${crib99.won}, delta_vs_v1=${crib99.margin - (-12)}, moves=${crib99.moves})`);

console.log("=== HEARTS (4p, 1-hand) ===");
for (const seed of [42, 99]) {
  const base = runHeartsBaseline(seed);
  const tas = runHeartsTas(seed, base);
  saveRun(base.record);
  saveRun(tas.record);
  console.log(`hearts s${seed}: base=${base.p0}pts (won=${base.won}, all=${JSON.stringify(base.pts)}) | tas=${tas.p0}pts (won=${tas.won}, prof=${tas.profile}, all=${JSON.stringify(tas.pts)}, delta=${tas.p0 - base.p0})`);
}

console.log("=== GIN RUMMY (2p, match to 100) ===");
for (const seed of [42, 99]) {
  const opp = ginMakeMediumBot(GIN_MEDIUM_PARAMS);
  const base = runGinMatch(seed, "baseline", ginMakeEasyBot(GIN_EASY_PARAMS), opp);
  let best = null;
  for (const knockAt of [3, 5, 7, 10]) {
    for (const chaseGin of [false, true]) {
      for (const pickupGain of [1, 3]) {
        for (const pairW of [1.0, 2.0]) {
          for (const runW of [1.0, 2.0]) {
            const bot = makeTasGinBot({ knockAt, chaseGin, pickupGain, pairW, runW });
            const cand = runGinMatch(seed, "tas", bot, opp);
            if (!best || cand.margin > best.margin) best = cand;
          }
        }
      }
    }
  }
  best.record.extra.baseline_delta = {
    baseline_margin: base.margin,
    baseline_scores: base.scores,
    tas_margin: best.margin,
    tas_scores: best.scores,
    margin_delta: best.margin - base.margin,
  };
  saveRun(base.record);
  saveRun(best.record);
  console.log(`gin s${seed}: base=${base.scores[0]}-${base.scores[1]} (margin=${base.margin}, won=${base.won}) | tas=${best.scores[0]}-${best.scores[1]} (margin=${best.margin}, won=${best.won}, delta=${best.margin - base.margin})`);
}

fs.writeFileSync("/tmp/parlour-adapter-work/summary_expand.json", JSON.stringify(summary, null, 2));
console.log("ALL 9 NEW RUNS GENERATED & DOUBLE-RUN VERIFIED.");
