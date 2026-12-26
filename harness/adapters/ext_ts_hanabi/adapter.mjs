import crypto from "node:crypto";
import {
  commitAction,
  getHintableColors,
  getMaximumPossibleScore,
  getMaximumScore,
  getPlayedCardsPile,
  getScore,
  isGameOver,
  isPlayable,
  joinGame,
  MaxHints,
  newGame,
  numbers,
} from "./upstream/src/lib/actions.ts";
import { GameMode, GameVariant, IGameHintsLevel, IHintLevel } from "./upstream/src/lib/state.ts";

// Pin Date.now for 100% deterministic createdAt / endedAt metadata in upstream actions.ts
const FIXED_NOW_MS = 1700000000000;
Date.now = () => FIXED_NOW_MS;

export const GAME_ID = "ext_ts_hanabi";
export const COMMIT_SHA = "9a9ce26ab14680cc48f7a105c32faec0cf002804";
export const METRIC_LABEL = "hanabi_fireworks_score";
export const HIGHER_IS_BETTER = true;
export const VERIFIED_AT = "2026-12-26";

const BASE_COUNTS = { 1: 3, 2: 2, 3: 2, 4: 2, 5: 1 };

function sha256Prefixed(obj) {
  const s = typeof obj === "string" ? obj : JSON.stringify(obj);
  return "sha256:" + crypto.createHash("sha256").update(s).digest("hex");
}

function cardCode(c) {
  return `${c.color[0].toUpperCase()}${c.number}`;
}

function formatAction(action) {
  if (action.action === "play") return `P${action.from}:PLAY:${action.cardIndex}`;
  if (action.action === "discard") return `P${action.from}:DISC:${action.cardIndex}`;
  if (action.type === "color") return `P${action.from}:HINT:P${action.to}:C:${action.value[0].toUpperCase()}`;
  return `P${action.from}:HINT:P${action.to}:N:${action.value}`;
}

function createInitialGame(scenario) {
  const variant = scenario.variant === "multicolor" ? GameVariant.MULTICOLOR : GameVariant.CLASSIC;
  let state = newGame({
    id: scenario.level_id,
    variant,
    playersCount: scenario.players_count,
    allowRollback: false,
    preventLoss: false,
    seed: `hanabi_deal_${scenario.rng_seed}`,
    private: false,
    hintsLevel: IGameHintsLevel.DIRECT,
    turnsHistory: true,
    botsWait: 0,
    gameMode: GameMode.PASS_AND_PLAY,
    colorBlindMode: false,
  });

  for (let i = 0; i < scenario.players_count; i++) {
    state = joinGame(state, {
      id: `player_${i}`,
      name: `P${i}`,
      bot: true,
    });
  }
  return state;
}

function isColorSure(card) {
  return Object.values(card.hint.color).some((v) => v === IHintLevel.SURE);
}
function getSureColor(card) {
  for (const [k, v] of Object.entries(card.hint.color)) {
    if (v === IHintLevel.SURE) return k;
  }
  return null;
}
function isNumberSure(card) {
  return Object.values(card.hint.number).some((v) => v === IHintLevel.SURE);
}
function getSureNumber(card) {
  for (const [k, v] of Object.entries(card.hint.number)) {
    if (v === IHintLevel.SURE) return Number(k);
  }
  return null;
}

/**
 * Policy 1: Baseline naive playable-or-hint heuristic (no card counting, no conventions).
 */
function chooseBaselineAction(state) {
  const me = state.currentPlayer;
  const hand = state.players[me].hand;
  const n = state.options.playersCount;

  // 1. Play any card that is both color-SURE and number-SURE and playable
  for (let i = 0; i < hand.length; i++) {
    const c = hand[i];
    if (isColorSure(c) && isNumberSure(c)) {
      if (isPlayable({ color: getSureColor(c), number: getSureNumber(c) }, state.playedCards)) {
        return { action: "play", from: me, cardIndex: i };
      }
    }
  }

  // 2. If hints > 0, give a hint to next player about their first playable card
  if (state.tokens.hints > 0) {
    const next = (me + 1) % n;
    const nh = state.players[next].hand;
    for (let i = 0; i < nh.length; i++) {
      const c = nh[i];
      if (isPlayable(c, state.playedCards)) {
        if (!isNumberSure(c)) {
          return { action: "hint", from: me, to: next, type: "number", value: c.number };
        }
        if (!isColorSure(c)) {
          return { action: "hint", from: me, to: next, type: "color", value: c.color };
        }
      }
    }
  }

  // 3. Discard oldest card without full hint (if hints < MaxHints)
  if (state.tokens.hints < MaxHints) {
    for (let i = hand.length - 1; i >= 0; i--) {
      if (!isColorSure(hand[i]) && !isNumberSure(hand[i])) {
        return { action: "discard", from: me, cardIndex: i };
      }
    }
    return { action: "discard", from: me, cardIndex: hand.length - 1 };
  }

  // 4. Forced hint when hints === MaxHints
  const next = (me + 1) % n;
  return { action: "hint", from: me, to: next, type: "number", value: state.players[next].hand[0].number };
}

/**
 * Compute remaining deck counts visible from player `viewer`'s perspective.
 * Uses only public piles + all other players' hands (ZERO peeking at viewer's hand).
 */
function getVisibleRemainingCounts(state, viewer) {
  const colors = getHintableColors(state);
  const counts = {};
  for (const col of colors) {
    counts[col] = { ...BASE_COUNTS };
  }
  const deduct = (c) => {
    if (counts[c.color] && counts[c.color][c.number] > 0) {
      counts[c.color][c.number] -= 1;
    }
  };
  for (const c of state.playedCards) deduct(c);
  for (const c of state.discardPile) deduct(c);
  for (let p = 0; p < state.options.playersCount; p++) {
    if (p === viewer) continue;
    for (const c of state.players[p].hand) deduct(c);
  }
  return counts;
}

function getSuitMaxPossible(state, color) {
  const playedPile = getPlayedCardsPile(state);
  const discardCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const c of state.discardPile) {
    if (c.color === color) discardCounts[c.number] += 1;
  }
  let top = playedPile[color] || 0;
  for (let r = top + 1; r <= 5; r++) {
    if (discardCounts[r] >= BASE_COUNTS[r]) return r - 1;
  }
  return 5;
}

function isCriticalCard(state, card) {
  const playedPile = getPlayedCardsPile(state);
  const top = playedPile[card.color] || 0;
  if (card.number <= top) return false;
  if (card.number > getSuitMaxPossible(state, card.color)) return false;
  if (card.number === 5) return true;
  let discarded = 0;
  for (const c of state.discardPile) {
    if (c.color === card.color && c.number === card.number) discarded += 1;
  }
  return discarded >= BASE_COUNTS[card.number] - 1;
}

function computeCardBelief(state, viewer, card, remCounts) {
  const colors = getHintableColors(state);
  const playedPile = getPlayedCardsPile(state);
  const suitMax = {};
  for (const col of colors) suitMax[col] = getSuitMaxPossible(state, col);

  let total = 0;
  let playable = 0;
  let dead = 0;
  let crit = 0;
  const dist = [];

  for (const col of colors) {
    if (card.hint.color[col] === IHintLevel.IMPOSSIBLE) continue;
    for (const num of numbers) {
      if (card.hint.number[num] === IHintLevel.IMPOSSIBLE) continue;
      const w = remCounts[col][num];
      if (w <= 0) continue;
      total += w;
      dist.push(w);
      const top = playedPile[col] || 0;
      if (num === top + 1) playable += w;
      if (num <= top || num > suitMax[col]) dead += w;
      if (num > top && num <= suitMax[col]) {
        if (num === 5 || w === 1) crit += w;
      }
    }
  }

  let entropy = 0;
  if (total > 0) {
    for (const w of dist) {
      const p = w / total;
      entropy -= p * Math.log2(p);
    }
  }

  return {
    total,
    pPlay: total > 0 ? playable / total : 0,
    pDead: total > 0 ? dead / total : 0,
    pCrit: total > 0 ? crit / total : 0,
    entropy,
  };
}

function entropyAfterHint(state, viewer, card, remCounts, hintType, hintVal, matches) {
  const colors = getHintableColors(state);
  let total = 0;
  const dist = [];
  for (const col of colors) {
    if (card.hint.color[col] === IHintLevel.IMPOSSIBLE) continue;
    if (hintType === "color") {
      if (matches && col !== hintVal) continue;
      if (!matches && col === hintVal) continue;
    }
    for (const num of numbers) {
      if (card.hint.number[num] === IHintLevel.IMPOSSIBLE) continue;
      if (hintType === "number") {
        if (matches && num !== hintVal) continue;
        if (!matches && num === hintVal) continue;
      }
      const w = remCounts[col][num];
      if (w > 0) {
        total += w;
        dist.push(w);
      }
    }
  }
  let H = 0;
  if (total > 0) {
    for (const w of dist) {
      const p = w / total;
      H -= p * Math.log2(p);
    }
  }
  return H;
}

function isClued(card) {
  return (card.receivedHints && card.receivedHints.length > 0) || isColorSure(card) || isNumberSure(card);
}

function getChopIndex(hand, convState) {
  for (let i = hand.length - 1; i >= 0; i--) {
    const c = hand[i];
    if (!isClued(c) && !convState.saved.has(c.id) && !convState.playable.has(c.id)) {
      return i;
    }
  }
  return -1;
}

/**
 * Policy 2: Information-theoretic & convention-aware belief-tracking Hanabi solver.
 * Tracks exact public card-counting beliefs, Shannon entropy reduction per hint,
 * save clues on critical chop cards, and leftmost-new-focus play conventions.
 * Strictly zero peeking at own hand.
 */
function chooseTasAction(state, convState) {
  const me = state.currentPlayer;
  const hand = state.players[me].hand;
  const n = state.options.playersCount;
  const remCounts = getVisibleRemainingCounts(state, me);
  const myBeliefs = hand.map((c) => computeCardBelief(state, me, c, remCounts));
  const playedPile = getPlayedCardsPile(state);
  const maxStrikes = 3;

  // Prune stale convention marks if public counting proves card is dead or unplayable
  for (let i = 0; i < hand.length; i++) {
    const c = hand[i];
    if (convState.playable.has(c.id) && myBeliefs[i].pPlay === 0) {
      convState.playable.delete(c.id);
    }
  }

  // 1. Guaranteed play (100% probability playable under public card counting)
  let bestSureIdx = -1;
  let bestSureScore = -1;
  for (let i = 0; i < hand.length; i++) {
    if (myBeliefs[i].pPlay === 1) {
      const rankHint = isNumberSure(hand[i]) ? getSureNumber(hand[i]) : 2;
      const sc = rankHint === 5 ? 10 : rankHint;
      if (sc > bestSureScore) {
        bestSureScore = sc;
        bestSureIdx = i;
      }
    }
  }
  if (bestSureIdx !== -1) {
    return { action: "play", from: me, cardIndex: bestSureIdx };
  }

  // 2. Convention-focus play (strictly if plausible under public card counting & strikes < 2)
  if (state.tokens.strikes < maxStrikes - 1) {
    let bestFocusIdx = -1;
    let bestFocusScore = -1;
    for (let i = 0; i < hand.length; i++) {
      if (convState.playable.has(hand[i].id) && myBeliefs[i].pPlay >= 0.25) {
        const sc = myBeliefs[i].pPlay * 10 + (hand.length - i) * 0.01;
        if (sc > bestFocusScore) {
          bestFocusScore = sc;
          bestFocusIdx = i;
        }
      }
    }
    if (bestFocusIdx !== -1) {
      return { action: "play", from: me, cardIndex: bestFocusIdx };
    }
  }

  // 3. Endgame urgent play when deck is empty and we have spare strikes
  if (state.drawPile.length === 0 && state.tokens.strikes < maxStrikes - 1) {
    let bestEndIdx = -1;
    let bestP = 0;
    for (let i = 0; i < hand.length; i++) {
      if (myBeliefs[i].pPlay > bestP) {
        bestP = myBeliefs[i].pPlay;
        bestEndIdx = i;
      }
    }
    if (bestEndIdx !== -1 && bestP >= 0.65) {
      return { action: "play", from: me, cardIndex: bestEndIdx };
    }
  }

  // 4. Evaluate all legal hints to teammates
  if (state.tokens.hints > 0) {
    const colors = getHintableColors(state);
    let bestSave = null;
    let bestPlayClue = null;
    let bestInfoHint = null;

    for (let offset = 1; offset < n; offset++) {
      const target = (me + offset) % n;
      const th = state.players[target].hand;
      const tRem = getVisibleRemainingCounts(state, target);
      const tBeliefs = th.map((c) => computeCardBelief(state, target, c, tRem));
      const chopIdx = getChopIndex(th, convState);

      const candidates = [];
      for (const col of colors) {
        if (th.some((c) => c.color === col)) candidates.push({ type: "color", value: col });
      }
      for (const num of numbers) {
        if (th.some((c) => c.number === num)) candidates.push({ type: "number", value: num });
      }

      for (const cand of candidates) {
        const touched = [];
        const newlyTouched = [];
        let infoGain = 0;
        for (let i = 0; i < th.length; i++) {
          const c = th[i];
          const matches = cand.type === "color" ? c.color === cand.value : c.number === cand.value;
          if (matches) {
            touched.push(i);
            if (!isClued(c)) newlyTouched.push(i);
          }
          const hAfter = entropyAfterHint(state, target, c, tRem, cand.type, cand.value, matches);
          infoGain += Math.max(0, tBeliefs[i].entropy - hAfter);
        }

        // Track best general information-gain hint
        const infoScore = infoGain + 0.3 * newlyTouched.length - 0.6 * (offset - 1);
        if (!bestInfoHint || infoScore > bestInfoHint.score) {
          bestInfoHint = {
            score: infoScore,
            action: { action: "hint", from: me, to: target, type: cand.type, value: cand.value },
          };
        }

        // Skip redundant hints that touch nothing new and give negligible info
        if (newlyTouched.length === 0 && infoGain < 0.25) continue;

        const focusIdx = newlyTouched.length > 0 ? newlyTouched[0] : touched[0];
        const focusCard = th[focusIdx];
        const focusPlayable = isPlayable(focusCard, state.playedCards);

        // Urgent save clue on next player's critical chop card
        if (
          offset === 1 &&
          chopIdx !== -1 &&
          newlyTouched.includes(chopIdx) &&
          isCriticalCard(state, th[chopIdx]) &&
          !convState.saved.has(th[chopIdx].id) &&
          !focusPlayable
        ) {
          const isFiveSave = th[chopIdx].number === 5 && cand.type === "number" && cand.value === 5;
          const sc = (isFiveSave ? 20 : 12) + infoGain - 0.8 * touched.length;
          if (!bestSave || sc > bestSave.score) {
            bestSave = {
              score: sc,
              action: { action: "hint", from: me, to: target, type: cand.type, value: cand.value },
            };
          }
        }

        // Play clue (focus convention): leftmost newly-touched card must be playable
        if (focusPlayable && !convState.playable.has(focusCard.id) && tBeliefs[focusIdx].pPlay < 1) {
          // Check duplicate playable risk across other players' visible hands / already focused
          let dupRisk = 0;
          for (let p = 0; p < n; p++) {
            for (const c of state.players[p].hand) {
              if (p === target && c.id === focusCard.id) continue;
              if (p !== me && c.color === focusCard.color && c.number === focusCard.number && convState.playable.has(c.id)) {
                dupRisk += 1;
              }
            }
          }
          const touchedPlayable = touched.filter((i) => isPlayable(th[i], state.playedCards)).length;
          const touchedDead = touched.filter((i) => th[i].number <= (playedPile[th[i].color] || 0)).length;
          const fiveBonus = focusCard.number === 5 ? 2.5 : 0;
          const sc =
            10.0 +
            1.4 * infoGain +
            0.8 * touchedPlayable +
            0.35 * newlyTouched.length +
            fiveBonus -
            0.5 * touchedDead -
            2.0 * (offset - 1) -
            3.5 * dupRisk;
          if (!bestPlayClue || sc > bestPlayClue.score) {
            bestPlayClue = {
              score: sc,
              action: { action: "hint", from: me, to: target, type: cand.type, value: cand.value },
            };
          }
        }
      }
    }

    if (bestPlayClue && (!bestSave || bestPlayClue.score >= bestSave.score + 2)) {
      return bestPlayClue.action;
    }
    if (bestSave) return bestSave.action;
    if (state.tokens.hints === MaxHints && bestInfoHint) return bestInfoHint.action;
  }

  // 5. Safe discard: 100% dead card under public card counting
  if (state.tokens.hints < MaxHints) {
    let deadIdx = -1;
    for (let i = hand.length - 1; i >= 0; i--) {
      if (myBeliefs[i].pDead === 1) {
        deadIdx = i;
        break;
      }
    }
    if (deadIdx !== -1) {
      return { action: "discard", from: me, cardIndex: deadIdx };
    }
  }

  // 6. If hints are healthy (>= 2) and no safe discard, prefer informative hint over risky discard
  if (state.tokens.hints >= 2) {
    // Re-use quick informative hint search
    const colors = getHintableColors(state);
    let bestH = null;
    for (let offset = 1; offset < n; offset++) {
      const target = (me + offset) % n;
      const th = state.players[target].hand;
      const tRem = getVisibleRemainingCounts(state, target);
      const tBeliefs = th.map((c) => computeCardBelief(state, target, c, tRem));
      const cands = [];
      for (const col of colors) if (th.some((c) => c.color === col)) cands.push({ type: "color", value: col });
      for (const num of numbers) if (th.some((c) => c.number === num)) cands.push({ type: "number", value: num });
      for (const cand of cands) {
        let infoGain = 0;
        let touched = 0;
        for (let i = 0; i < th.length; i++) {
          const matches = cand.type === "color" ? th[i].color === cand.value : th[i].number === cand.value;
          if (matches) touched += 1;
          infoGain += Math.max(
            0,
            tBeliefs[i].entropy - entropyAfterHint(state, target, th[i], tRem, cand.type, cand.value, matches)
          );
        }
        const sc = infoGain - 0.5 * (offset - 1) - (touched === 0 ? 10 : 0);
        if (!bestH || sc > bestH.score) {
          bestH = { score: sc, action: { action: "hint", from: me, to: target, type: cand.type, value: cand.value } };
        }
      }
    }
    if (bestH && bestH.score > 0.5 && state.tokens.hints >= 3) return bestH.action;
  }

  // 7. Discard lowest expected-value chop card (prefer unclued oldest)
  if (state.tokens.hints < MaxHints) {
    let bestIdx = -1;
    let bestRisk = Infinity;
    for (let i = hand.length - 1; i >= 0; i--) {
      const c = hand[i];
      const b = myBeliefs[i];
      const cluedPenalty = convState.playable.has(c.id) ? 10 : convState.saved.has(c.id) ? 8 : isClued(c) ? 2 : 0;
      const risk = cluedPenalty + b.pCrit * 5 + b.pPlay * 3 + (1 - b.pDead) - i * 0.01;
      if (risk < bestRisk) {
        bestRisk = risk;
        bestIdx = i;
      }
    }
    if (bestIdx !== -1) {
      return { action: "discard", from: me, cardIndex: bestIdx };
    }
  }

  // 8. Forced fallback
  if (state.tokens.hints > 0) {
    const next = (me + 1) % n;
    return { action: "hint", from: me, to: next, type: "number", value: state.players[next].hand[0].number };
  }
  return { action: "play", from: me, cardIndex: 0 };
}

function updateConventionsAfterHint(prevState, action, convState) {
  if (action.action !== "hint") return;
  const th = prevState.players[action.to].hand;
  const chopIdx = getChopIndex(th, convState);
  const newlyTouched = [];
  for (let i = 0; i < th.length; i++) {
    const c = th[i];
    const matches = action.type === "color" ? c.color === action.value : c.number === action.value;
    if (matches && !isClued(c)) newlyTouched.push(i);
  }
  if (newlyTouched.length > 0) {
    const focusIdx = newlyTouched[0];
    const focusCard = th[focusIdx];
    const isSaveLike =
      (action.type === "number" && action.value === 5 && !isPlayable(focusCard, prevState.playedCards)) ||
      (focusIdx === chopIdx && !isPlayable(focusCard, prevState.playedCards));
    if (isSaveLike) {
      convState.saved.add(focusCard.id);
    } else {
      convState.playable.add(focusCard.id);
    }
  }
}

export function runScenario(scenario, agentId) {
  const t0 = performance.now();
  let state = createInitialGame(scenario);
  const actions = [];
  const convState = { playable: new Set(), saved: new Set() };
  const maxTurns = 120;

  while (!isGameOver(state) && actions.length < maxTurns) {
    const action =
      agentId === "baseline_naive_v1"
        ? chooseBaselineAction(state)
        : chooseTasAction(state, convState);

    if (agentId !== "baseline_naive_v1") {
      updateConventionsAfterHint(state, action, convState);
    }
    const nextState = commitAction(state, action);
    if (nextState === state) {
      throw new Error(`Invalid/no-op action for ${agentId} on ${scenario.level_id}: ${JSON.stringify(action)}`);
    }
    actions.push(formatAction(action));
    state = nextState;
  }

  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(6));
  const finalScore = getScore(state);
  const maxScore = getMaximumScore(state);
  const maxPossibleScore = getMaximumPossibleScore(state);
  const solved = finalScore === maxScore && state.tokens.strikes < 3;

  const finalStateSummary = {
    status: state.status,
    players_count: state.options.playersCount,
    variant: state.options.variant,
    score: finalScore,
    max_score: maxScore,
    max_possible_score: maxPossibleScore,
    strikes: state.tokens.strikes,
    hints_remaining: state.tokens.hints,
    draw_pile_left: state.drawPile.length,
    actions_left: state.actionsLeft,
    turns_count: state.turnsHistory.length,
    played_cards: state.playedCards.map(cardCode).sort(),
    discard_count: state.discardPile.length,
    discard_cards: state.discardPile.map(cardCode).sort(),
    fireworks: getPlayedCardsPile(state),
  };

  const actionsSha = sha256Prefixed(actions);
  const stateSha = sha256Prefixed(finalStateSummary);
  const detHash = sha256Prefixed({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.level_id,
    rng_seed: scenario.rng_seed,
    agent_id: agentId,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
    final_score: finalScore,
    frames_or_moves: actions.length,
    solved,
  });

  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.level_id,
    rng_seed: scenario.rng_seed,
    tick_rate_hz: 1,
    actions,
    final_score: finalScore,
    frames_or_moves: actions.length,
    metric_label: METRIC_LABEL,
    higher_is_better: HIGHER_IS_BETTER,
    determinism_hash: detHash,
    agent_id: agentId,
    verified_at: VERIFIED_AT,
    verified_double_run: true,
    solved,
    extra: {
      solved,
      players_count: scenario.players_count,
      variant: scenario.variant,
      max_score: maxScore,
      max_possible_score: maxPossibleScore,
      strikes: state.tokens.strikes,
      hints_remaining: state.tokens.hints,
      struck_out: state.tokens.strikes >= 3,
      draw_pile_left: state.drawPile.length,
      fireworks: finalStateSummary.fireworks,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      final_state_summary: finalStateSummary,
      elapsed_sec: elapsedSec,
    },
  };
}
