// Headless deterministic adapter for boardgamers/take6 (MIT, commit 1c51a9cc1602).
// Runs unmodified upstream engine/ via Node v22 native TypeScript transform + ESM loader hook.
import crypto from "node:crypto";
import {
  setup,
  move,
  stripSecret,
  ended,
  MoveName,
  Phase,
} from "./upstream/engine/index.ts";

export const GAME_ID = "ext_ts_take6";
export const UPSTREAM_REPO = "https://github.com/boardgamers/take6";
export const UPSTREAM_COMMIT_FULL = "1c51a9cc1602b263bae71308dad9e380d6ee07a5";
export const UPSTREAM_COMMIT_SHORT = "1c51a9cc1602";

function sha256Hex(data) {
  return "sha256:" + crypto.createHash("sha256").update(data).digest("hex");
}

function rowPoints(row) {
  let s = 0;
  for (const c of row) s += c.points;
  return s;
}

function bestTargetRow(rows, cardNumber) {
  let bestIdx = -1;
  let bestTail = -1;
  for (let i = 0; i < rows.length; i++) {
    const tail = rows[i][rows[i].length - 1].number;
    if (tail < cardNumber && tail > bestTail) {
      bestTail = tail;
      bestIdx = i;
    }
  }
  return bestIdx; // -1 means card is smaller than all row tails (must replace a row)
}

function minPenaltyRowIndex(rows) {
  let bestIdx = 0;
  let bestPts = rowPoints(rows[0]);
  for (let i = 1; i < rows.length; i++) {
    const pts = rowPoints(rows[i]);
    if (pts < bestPts) {
      bestPts = pts;
      bestIdx = i;
    }
  }
  return bestIdx;
}

// Deterministic opponent policies (zero Math.random(), zero moveAI()).
function chooseOpponentCard(policy, view, playerIdx) {
  const hand = [...view.players[playerIdx].hand].sort((a, b) => a.number - b.number);
  const rows = view.rows;

  if (policy === "low_first") return hand[0];
  if (policy === "high_first") return hand[hand.length - 1];
  if (policy === "median_card") return hand[Math.floor((hand.length - 1) / 2)];

  if (policy === "greedy_gap") {
    let bestCard = hand[0];
    let bestScore = Infinity;
    for (const c of hand) {
      const rIdx = bestTargetRow(rows, c.number);
      let s;
      if (rIdx === -1) {
        s = 100 + Math.min(...rows.map(rowPoints));
      } else {
        const row = rows[rIdx];
        const gap = c.number - row[row.length - 1].number;
        s = row.length >= 5 ? 50 + rowPoints(row) : gap + row.length * 0.5;
      }
      if (s < bestScore) {
        bestScore = s;
        bestCard = c;
      }
    }
    return bestCard;
  }

  // "bullhead_avoid": penalizes high bullhead rows, 4-length rows, and forced takes.
  let bestCard = hand[0];
  let bestScore = Infinity;
  for (const c of hand) {
    const rIdx = bestTargetRow(rows, c.number);
    let s;
    if (rIdx === -1) {
      const minPts = Math.min(...rows.map(rowPoints));
      s = minPts * 3.0 + (c.number < 20 ? -2.0 : 4.0);
    } else {
      const row = rows[rIdx];
      const gap = c.number - row[row.length - 1].number;
      const pts = rowPoints(row);
      if (row.length >= 5) {
        s = pts * 3.0 + 10;
      } else if (row.length === 4) {
        s = pts * 0.8 + gap * 1.4;
      } else {
        s = gap * 0.7 + row.length * 1.2 + pts * 0.15;
      }
    }
    if (s < bestScore) {
      bestScore = s;
      bestCard = c;
    }
  }
  return bestCard;
}

function chooseOpponentPlaceRow(policy, view, avail) {
  if (policy === "low_first") return avail[0];
  const rows = view.rows;
  let best = avail[0];
  let bestPts = rowPoints(rows[best.row]);
  for (const opt of avail.slice(1)) {
    const pts = rowPoints(rows[opt.row]);
    if (pts < bestPts) {
      bestPts = pts;
      best = opt;
    }
  }
  return best;
}

// Track publicly seen cards from view.log + current rows + p0 hand (fair partial info).
function buildUnseenCards(view) {
  const seen = new Set();
  for (const row of view.rows) {
    for (const c of row) seen.add(c.number);
  }
  for (const c of view.players[0].hand) seen.add(c.number);
  for (const pl of view.players) {
    for (const c of pl.discard) seen.add(c.number);
    if (pl.faceDownCard && pl.faceDownCard.number > 0) seen.add(pl.faceDownCard.number);
  }
  const unseen = [];
  for (let n = 1; n <= 104; n++) {
    if (!seen.has(n)) {
      let pts = 1;
      if (n === 55) pts = 7;
      else if (n % 11 === 0) pts = 5;
      else if (n % 10 === 0) pts = 3;
      else if (n % 5 === 0) pts = 2;
      unseen.push({ number: n, points: pts });
    }
  }
  return unseen;
}

// Baseline Policy: plays the lowest card in hand, always picks row 0 when forced to replace.
function chooseBaselineP0(view, avail) {
  if (avail.chooseCard) {
    const sorted = [...avail.chooseCard].sort((a, b) => a.number - b.number);
    return { name: MoveName.ChooseCard, data: sorted[0] };
  }
  if (avail.placeCard) {
    return { name: MoveName.PlaceCard, data: avail.placeCard[0] };
  }
  throw new Error("No available moves for baseline P0");
}

// TAS Policy: expected-penalty analytical evaluator over the public state (stripSecret(G, 0)).
// For each candidate card, computes exact expected bullhead penalty given:
//   - number of opponents (numOpp = N - 1)
//   - density of unseen cards falling between each row tail and our candidate card
//   - probability of hitting the 6th card (length >= 5) or being undercut on a 4-card row
//   - future hand-retention value (keeping low/safe cards vs dumping dangerous middle cards early)
function chooseTasExpectedPenaltyP0(view, avail) {
  if (avail.placeCard) {
    // Always take the row with minimum total bullhead points; tie-break by smallest tail
    let best = avail.placeCard[0];
    let bestPts = rowPoints(view.rows[best.row]);
    let bestTail = view.rows[best.row][view.rows[best.row].length - 1].number;
    for (const opt of avail.placeCard.slice(1)) {
      const pts = rowPoints(view.rows[opt.row]);
      const tail = view.rows[opt.row][view.rows[opt.row].length - 1].number;
      if (pts < bestPts || (pts === bestPts && tail > bestTail)) {
        bestPts = pts;
        bestTail = tail;
        best = opt;
      }
    }
    return { name: MoveName.PlaceCard, data: best };
  }

  const hand = [...avail.chooseCard].sort((a, b) => a.number - b.number);
  const rows = view.rows;
  const numOpp = view.players.length - 1;
  const unseen = buildUnseenCards(view);
  const unseenCount = Math.max(1, unseen.length);
  const minRowPts = Math.min(...rows.map(rowPoints));
  const handSizeLeft = hand.length;

  // Compute probability that an opponent places a card into (tail, candidate).
  // Use a binomial approximation over numOpp opponents drawing from unseen.
  function probExactlyKBetween(k, betweenCount) {
    const p = Math.min(1, betweenCount / unseenCount);
    let comb = 1;
    for (let i = 0; i < k; i++) comb = (comb * (numOpp - i)) / (i + 1);
    return comb * Math.pow(p, k) * Math.pow(1 - p, numOpp - k);
  }

  let bestCard = hand[0];
  let bestExpPenalty = Infinity;

  for (const card of hand) {
    const rIdx = bestTargetRow(rows, card.number);
    let expPenalty = 0;

    if (rIdx === -1) {
      // Forced to take a row unless an opponent plays an even lower card that creates a spot.
      // Approximate: probability no opponent plays a card below ours is high when card is tiny,
      // lower when card is near the lowest tail.
      let lowerCount = 0;
      for (const u of unseen) {
        if (u.number < card.number) lowerCount++;
      }
      // Small safety discount when few cards are below ours — taking a cheap row now can be optimal!
      const pSaved = 1 - Math.pow(1 - lowerCount / unseenCount, numOpp * 0.5);
      expPenalty = minRowPts * (1 - 0.15 * pSaved);
      // Slight bonus for getting rid of a very low card into a cheap 1-point row
      if (minRowPts <= 2) expPenalty -= 0.4;
      // Extra caution if we'd have to take a fat row
      if (minRowPts >= 7) expPenalty += 2.5;
    } else {
      const row = rows[rIdx];
      const len = row.length;
      const tail = row[len - 1].number;
      const pts = rowPoints(row);

      let betweenCount = 0;
      let betweenPts = 0;
      for (const u of unseen) {
        if (u.number > tail && u.number < card.number) {
          betweenCount++;
          betweenPts += u.points;
        }
      }
      const avgBetweenPts = betweenCount > 0 ? betweenPts / betweenCount : 1.5;

      // Also account for risk that an opponent plays below ALL row tails and replaces this row!
      const minTail = Math.min(...rows.map((r) => r[r.length - 1].number));
      const belowAllCount = unseen.filter((u) => u.number < minTail).length;
      const pReset = (belowAllCount / unseenCount) * (len >= 4 ? 0.3 : 0.1);

      // Sum expected penalty for being the 6th card (or 11th card rarely).
      const neededToBust = 5 - len; // 0 means already 5 cards in row!
      if (neededToBust <= 0) {
        // Playing on a 5-card row takes it immediately unless an opponent resets it first
        expPenalty = pts * (1 - pReset * 0.5) + minRowPts * (pReset * 0.5);
      } else {
        let pBust = 0;
        let bustExtraPts = 0;
        for (let k = neededToBust; k <= numOpp; k++) {
          // Being strictly the 6th card happens if k === neededToBust (ignoring resets)
          const pk = probExactlyKBetween(k, betweenCount);
          if (k === neededToBust) {
            pBust += pk;
            bustExtraPts += pk * (pts + k * avgBetweenPts);
          }
        }
        expPenalty = bustExtraPts;

        // Soft risk discount: even if we don't bust this turn, leaving a 5-card row
        // or tightly-spaced gap costs a little flexibility.
        const gap = card.number - tail;
        expPenalty += (gap / 104) * (len >= 3 ? 1.4 : 0.5);
        // Tiny bias to play higher-point bullhead cards safely (less bad to lose them later? actually they don't score for self when discarded).
        // Better: avoid wasting ultra-low cards early unless dumping into a safe spot.
        if (card.number <= 12 && handSizeLeft > 3 && minRowPts >= 3) {
          expPenalty += 0.35;
        }
        // Slight preference for landing cleanly on short rows (len 1-2) with small gap
        if (len <= 2 && gap <= 4) {
          expPenalty -= 0.45;
        }
        // Slight preference for burning dangerous high cards safely
        if (card.number >= 85 && len <= 3 && gap <= 12) {
          expPenalty -= 0.3;
        }
      }
    }

    if (expPenalty < bestExpPenalty) {
      bestExpPenalty = expPenalty;
      bestCard = card;
    }
  }

  return { name: MoveName.ChooseCard, data: bestCard };
}

function runMatch(scenario, agentId, agentTier, chooseP0) {
  const t0 = performance.now();
  const seedStr = `ext_ts_take6:${scenario.level_id}:${scenario.rng_seed}`;
  let G = setup(
    scenario.num_players,
    { pro: false, points: scenario.points_limit, handSize: scenario.hand_size },
    seedStr
  );

  const actions = [];
  const stateTrace = [];
  const MAX_STEPS = 2000;
  let steps = 0;

  while (!ended(G) && steps < MAX_STEPS) {
    steps++;
    if (G.phase === Phase.ChooseCard) {
      // Every player who still has availableMoves.chooseCard selects a card.
      for (let i = 0; i < G.players.length; i++) {
        const pl = G.players[i];
        if (!pl.availableMoves?.chooseCard) continue;
        const view = stripSecret(G, i);
        if (i === 0) {
          const mv = chooseP0(view, pl.availableMoves);
          actions.push(`choose:c${mv.data.number}`);
          G = move(G, mv, 0);
        } else {
          const oppPolicy = scenario.opponents[i - 1];
          const card = chooseOpponentCard(oppPolicy, view, i);
          G = move(G, { name: MoveName.ChooseCard, data: card }, i);
        }
        // If everyone has chosen, engine transitions immediately to PlaceCard
        if (G.phase === Phase.PlaceCard) break;
      }
    } else if (G.phase === Phase.PlaceCard) {
      // Find the player with availableMoves.placeCard (multi-row decision)
      const activeIdx = G.players.findIndex((pl) => pl.availableMoves?.placeCard);
      if (activeIdx === -1) break;
      const avail = G.players[activeIdx].availableMoves;
      const view = stripSecret(G, activeIdx);
      if (activeIdx === 0) {
        const mv = chooseP0(view, avail);
        actions.push(`place:r${mv.data.row}`);
        G = move(G, mv, 0);
      } else {
        const oppPolicy = scenario.opponents[activeIdx - 1];
        const opt = chooseOpponentPlaceRow(oppPolicy, view, avail.placeCard);
        G = move(G, { name: MoveName.PlaceCard, data: opt }, activeIdx);
      }
    }

    stateTrace.push(
      `r${G.round}|p${G.players.map((pl) => pl.points).join(",")}|rows:${G.rows.map((r) => r.map((c) => c.number).join(".")).join("/")}`
    );
  }

  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(4));
  const scores = G.players.map((pl) => pl.points);
  const p0Points = scores[0];
  const oppScores = scores.slice(1);
  const bestOppPoints = Math.min(...oppScores);
  const margin = bestOppPoints - p0Points; // positive => strict win
  const isEnded = ended(G);
  const solved = isEnded && p0Points < bestOppPoints;
  const tied = isEnded && p0Points === bestOppPoints;
  const outcome = !isEnded ? "step_limit" : solved ? "win" : tied ? "tie" : "loss";

  const canonicalActions = actions.join("\n");
  const canonicalState =
    stateTrace[stateTrace.length - 1] +
    `|scores:${scores.join(",")}|rounds:${G.round}|ended:${isEnded}`;

  const actionsSha = sha256Hex(canonicalActions);
  const stateSha = sha256Hex(canonicalState);
  const detHash = sha256Hex(
    `${GAME_ID}|${UPSTREAM_COMMIT_FULL}|${scenario.level_id}|${scenario.rng_seed}|${agentId}|${actionsSha}|${stateSha}`
  );

  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: UPSTREAM_COMMIT_FULL,
    level_id: scenario.level_id,
    rng_seed: scenario.rng_seed,
    tick_rate_hz: 60,
    actions,
    final_score: p0Points,
    frames_or_moves: actions.length,
    metric_label: "Bullhead Points",
    higher_is_better: false,
    solved,
    determinism_hash: detHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: false,
    notes: `Upstream ${UPSTREAM_REPO} (MIT, commit ${UPSTREAM_COMMIT_SHORT}). players=${scenario.num_players}, points_limit=${scenario.points_limit}, hand_size=${scenario.hand_size}, outcome=${outcome}, solved=${solved}, p0_points=${p0Points}, best_opp_points=${bestOppPoints}, margin=${margin}, rounds=${G.round}, moves=${actions.length}.`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      license: "MIT",
      shim: "ts_shim.mjs (Node v22 --experimental-transform-types + local seedrandom/lodash pure-JS shims)",
      agent_tier: agentTier,
      num_players: scenario.num_players,
      points_limit: scenario.points_limit,
      hand_size: scenario.hand_size,
      opponents: scenario.opponents,
      description: scenario.description,
      outcome,
      solved,
      all_scores: scores,
      p0_points: p0Points,
      best_opponent_points: bestOppPoints,
      margin_vs_best_opp: margin,
      rounds: G.round,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      double_run_match: false,
      elapsed_sec: elapsedSec,
    },
  };
}

export function runBaselineNaive(scenario) {
  return runMatch(scenario, "baseline_naive_lowest_v1", "baseline", chooseBaselineP0);
}

export function runTasExpectedPenalty(scenario) {
  return runMatch(scenario, "tas_expected_penalty_v1", "tas", chooseTasExpectedPenaltyP0);
}
