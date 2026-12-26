import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

export const CATEGORIES = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "threeOfAKind",
  "fourOfAKind",
  "fullHouse",
  "smallStraight",
  "largeStraight",
  "yahtzee",
  "chance",
];

// Typical expected-value baseline cost for consuming a category (used for opportunity-cost EV)
const BASE_CAT_EV = {
  "1": 2.0,
  "2": 4.0,
  "3": 6.5,
  "4": 9.0,
  "5": 11.5,
  "6": 14.0,
  threeOfAKind: 15.5,
  fourOfAKind: 9.0,
  fullHouse: 15.0,
  smallStraight: 17.5,
  largeStraight: 16.5,
  yahtzee: 6.5,
  chance: 21.0,
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function loadUpstreamClasses(upstreamDir, seed) {
  const rng = mulberry32(seed);
  const mathProxy = Object.create(Math);
  mathProxy.random = rng;

  const sandbox = {
    Math: mathProxy,
    Array,
    Error,
    Object,
    Number,
    String,
    Boolean,
    console,
  };
  const ctx = vm.createContext(sandbox);

  const evalSrc = fs.readFileSync(path.join(upstreamDir, "src/evaluateDice.js"), "utf8");
  const gameSrc = fs.readFileSync(path.join(upstreamDir, "src/individualGame.js"), "utf8");
  const turnSrc = fs.readFileSync(path.join(upstreamDir, "src/turn.js"), "utf8");

  vm.runInContext(
    `${evalSrc}\n${gameSrc}\n${turnSrc}\nthis.__exports = { ScoreOfThrow, individualGame, Turn };`,
    ctx,
    { filename: "upstream_yahtzee_bundle.js" }
  );

  return sandbox.__exports;
}

// ---------- Precompute all 252 sorted 5-dice hands and reroll transitions ----------
const FACT = [1, 1, 2, 6, 24, 120];
function handKey(sorted) {
  return (
    sorted[0] * 10000 +
    sorted[1] * 1000 +
    sorted[2] * 100 +
    sorted[3] * 10 +
    sorted[4]
  );
}

const HANDS = [];
const HAND_INDEX = new Map();
for (let a = 1; a <= 6; a++) {
  for (let b = a; b <= 6; b++) {
    for (let c = b; c <= 6; c++) {
      for (let d = c; d <= 6; d++) {
        for (let e = d; e <= 6; e++) {
          const h = [a, b, c, d, e];
          HAND_INDEX.set(handKey(h), HANDS.length);
          HANDS.push(h);
        }
      }
    }
  }
}

// Precompute sorted reroll outcomes with multinomial probabilities for k = 0..5
const REROLL_OUTCOMES = [[{ dice: [], prob: 1 }]];
for (let k = 1; k <= 5; k++) {
  const denom = Math.pow(6, k);
  const outcomes = [];
  const cur = [];
  function gen(minFace, left) {
    if (left === 0) {
      const counts = [0, 0, 0, 0, 0, 0, 0];
      for (let i = 0; i < cur.length; i++) counts[cur[i]]++;
      let ways = FACT[k];
      for (let f = 1; f <= 6; f++) ways /= FACT[counts[f]];
      outcomes.push({ dice: cur.slice(), prob: ways / denom });
      return;
    }
    for (let f = minFace; f <= 6; f++) {
      cur.push(f);
      gen(f, left - 1);
      cur.pop();
    }
  }
  gen(1, k);
  REROLL_OUTCOMES.push(outcomes);
}

// Build score table for all 252 hands using upstream ScoreOfThrow
function buildScoreTable(ScoreOfThrow) {
  const table = new Array(HANDS.length);
  for (let hi = 0; hi < HANDS.length; hi++) {
    const sc = new ScoreOfThrow(HANDS[hi]);
    const row = new Int16Array(CATEGORIES.length);
    for (let ci = 0; ci < CATEGORIES.length; ci++) {
      row[ci] = sc.getSpecificScore(CATEGORIES[ci]);
    }
    table[hi] = row;
  }
  return table;
}

// Unique kept-dice multisets for a given hand index
const UNIQUE_KEEPS_CACHE = new Map();
function getUniqueKeeps(sortedDice) {
  const key = handKey(sortedDice);
  let cached = UNIQUE_KEEPS_CACHE.get(key);
  if (cached) return cached;
  const seen = new Set();
  const keeps = [];
  for (let mask = 0; mask < 32; mask++) {
    const kept = [];
    for (let i = 0; i < 5; i++) {
      if ((mask & (1 << i)) !== 0) kept.push(sortedDice[i]);
    }
    const sig = kept.join(",");
    if (!seen.has(sig)) {
      seen.add(sig);
      keeps.push(kept);
    }
  }
  UNIQUE_KEEPS_CACHE.set(key, keeps);
  return keeps;
}

// Map a kept multiset back to concrete indices in actual dice (lowest indices first)
function keptToFixedIndices(dice, kept) {
  const need = kept.slice();
  const fixed = [];
  for (let i = 0; i < dice.length; i++) {
    const pos = need.indexOf(dice[i]);
    if (pos !== -1) {
      fixed.push(i);
      need.splice(pos, 1);
    }
  }
  return fixed;
}

function mergeSortedHandIndex(kept, rolled) {
  const merged = kept.concat(rolled);
  merged.sort((a, b) => a - b);
  return HAND_INDEX.get(handKey(merged));
}

// Upper-bonus-aware terminal value of scoring category ci on hand hi
function upperBonusEstimate(upperSum, openMask) {
  if (upperSum >= 63) return 35.0;
  let maxPossible = upperSum;
  let expectedAdd = 0;
  for (let f = 1; f <= 6; f++) {
    if ((openMask & (1 << (f - 1))) !== 0) {
      maxPossible += 5 * f;
      expectedAdd += 3 * f; // 3-of-each par benchmark
    }
  }
  if (maxPossible < 63) return 0.0;
  const need = 63 - upperSum;
  const margin = expectedAdd - need;
  // Smooth probability proxy centered on 3-of-each par
  const p = 1 / (1 + Math.exp(-margin / 4.5));
  return 35.0 * p;
}

function evaluateBestCategory(scoreRow, openMask, upperSum, turnsRemaining) {
  let bestCi = -1;
  let bestVal = -1e18;
  const curBonusEv = upperBonusEstimate(upperSum, openMask);
  // Last turn: strictly maximize actual total score (+35 bonus if upper crosses 63)
  if (turnsRemaining === 1) {
    for (let ci = 0; ci < CATEGORIES.length; ci++) {
      if ((openMask & (1 << ci)) === 0) continue;
      let pts = scoreRow[ci];
      if (ci < 6 && upperSum < 63 && upperSum + pts >= 63) pts += 35;
      if (pts > bestVal) {
        bestVal = pts;
        bestCi = ci;
      }
    }
    return { ci: bestCi, val: bestVal };
  }

  for (let ci = 0; ci < CATEGORIES.length; ci++) {
    if ((openMask & (1 << ci)) === 0) continue;
    const pts = scoreRow[ci];
    const nextMask = openMask ^ (1 << ci);
    const nextUpper = ci < 6 ? upperSum + pts : upperSum;
    const bonusDelta =
      ci < 6
        ? upperBonusEstimate(nextUpper, nextMask) - curBonusEv
        : 0;
    // Opportunity cost of spending category ci rather than keeping it open
    const oppCost = BASE_CAT_EV[CATEGORIES[ci]];
    const val = pts + bonusDelta - oppCost;
    if (val > bestVal) {
      bestVal = val;
      bestCi = ci;
    }
  }
  return { ci: bestCi, val: bestVal };
}

function chooseOptimalHold(dice, rollsLeft, openMask, upperSum, turnsRemaining, scoreTable) {
  const sorted = dice.slice().sort((a, b) => a - b);
  const startHi = HAND_INDEX.get(handKey(sorted));

  // Precompute V0[h] = optimal throw-3 category value for every hand h
  const V0 = new Float64Array(HANDS.length);
  for (let hi = 0; hi < HANDS.length; hi++) {
    V0[hi] = evaluateBestCategory(scoreTable[hi], openMask, upperSum, turnsRemaining).val;
  }

  if (rollsLeft === 1) {
    let bestKeep = sorted;
    let bestEv = -1e18;
    const keeps = getUniqueKeeps(sorted);
    for (const kept of keeps) {
      const k = 5 - kept.length;
      const outcomes = REROLL_OUTCOMES[k];
      let ev = 0;
      for (let oi = 0; oi < outcomes.length; oi++) {
        const hi = mergeSortedHandIndex(kept, outcomes[oi].dice);
        ev += outcomes[oi].prob * V0[hi];
      }
      if (ev > bestEv) {
        bestEv = ev;
        bestKeep = kept;
      }
    }
    return { kept: bestKeep, ev: bestEv };
  }

  // rollsLeft === 2: compute exact V1[h] for all 252 hands first, then pick best hold for startHi
  const V1 = new Float64Array(HANDS.length);
  for (let hi = 0; hi < HANDS.length; hi++) {
    const hDice = HANDS[hi];
    const keeps = getUniqueKeeps(hDice);
    let best = -1e18;
    for (const kept of keeps) {
      const k = 5 - kept.length;
      const outcomes = REROLL_OUTCOMES[k];
      let ev = 0;
      for (let oi = 0; oi < outcomes.length; oi++) {
        const nhi = mergeSortedHandIndex(kept, outcomes[oi].dice);
        ev += outcomes[oi].prob * V0[nhi];
      }
      if (ev > best) best = ev;
    }
    V1[hi] = best;
  }

  let bestKeep = sorted;
  let bestEv = -1e18;
  const keeps = getUniqueKeeps(sorted);
  for (const kept of keeps) {
    const k = 5 - kept.length;
    const outcomes = REROLL_OUTCOMES[k];
    let ev = 0;
    for (let oi = 0; oi < outcomes.length; oi++) {
      const nhi = mergeSortedHandIndex(kept, outcomes[oi].dice);
      ev += outcomes[oi].prob * V1[nhi];
    }
    if (ev > bestEv) {
      bestEv = ev;
      bestKeep = kept;
    }
  }
  return { kept: bestKeep, ev: bestEv };
}

// Greedy baseline hold rule: keep all dice of the most frequent face value (tie-break higher face)
function chooseGreedyHold(dice) {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const d of dice) counts[d]++;
  let bestFace = 1;
  for (let f = 2; f <= 6; f++) {
    if (counts[f] >= counts[bestFace]) bestFace = f;
  }
  const fixed = [];
  for (let i = 0; i < dice.length; i++) {
    if (dice[i] === bestFace) fixed.push(i);
  }
  return fixed;
}

function chooseGreedyCategory(scoreOfThrow, openMask) {
  let bestCi = -1;
  let bestScore = -1;
  for (let ci = 0; ci < CATEGORIES.length; ci++) {
    if ((openMask & (1 << ci)) === 0) continue;
    const pts = scoreOfThrow.getSpecificScore(CATEGORIES[ci]);
    if (pts > bestScore) {
      bestScore = pts;
      bestCi = ci;
    }
  }
  return { ci: bestCi, pts: bestScore };
}

export const AGENTS = [
  { id: "baseline", tier: "greedy_immediate_score", description: "Holds most frequent die face; picks highest immediate-score open category." },
  { id: "tas_solver", tier: "exact_2roll_ev_dp", description: "Exact 2-reroll expected-value hold optimization over 252 hands with upper-bonus-aware category valuation." },
];

export function playGame(upstreamDir, seed, agentDef) {
  const { ScoreOfThrow, individualGame, Turn } = loadUpstreamClasses(upstreamDir, seed);
  const scoreTable = agentDef.id === "tas_solver" ? buildScoreTable(ScoreOfThrow) : null;

  const game = new individualGame();
  let openMask = (1 << CATEGORIES.length) - 1;
  const actions = [];
  let totalDecisions = 0;

  for (let turnIdx = 0; turnIdx < CATEGORIES.length; turnIdx++) {
    const turn = new Turn();
    const turnsRemaining = CATEGORIES.length - turnIdx;
    const upperSum = game.calculateNumberThrows();

    // Roll 1
    turn.throwTheDice([]);
    let dice = turn.showDice().slice();
    actions.push({ turn: turnIdx + 1, type: "roll", roll: 1, dice: dice.slice() });

    // Hold 1 + Roll 2
    let fixed1;
    if (agentDef.id === "baseline") {
      fixed1 = chooseGreedyHold(dice);
    } else {
      const opt1 = chooseOptimalHold(dice, 2, openMask, upperSum, turnsRemaining, scoreTable);
      fixed1 = keptToFixedIndices(dice, opt1.kept);
    }
    totalDecisions++;
    actions.push({ turn: turnIdx + 1, type: "hold", after_roll: 1, fixed_indices: fixed1 });

    turn.throwTheDice(fixed1);
    dice = turn.showDice().slice();
    actions.push({ turn: turnIdx + 1, type: "roll", roll: 2, dice: dice.slice() });

    // Hold 2 + Roll 3
    let fixed2;
    if (agentDef.id === "baseline") {
      fixed2 = chooseGreedyHold(dice);
    } else {
      const opt2 = chooseOptimalHold(dice, 1, openMask, upperSum, turnsRemaining, scoreTable);
      fixed2 = keptToFixedIndices(dice, opt2.kept);
    }
    totalDecisions++;
    actions.push({ turn: turnIdx + 1, type: "hold", after_roll: 2, fixed_indices: fixed2 });

    turn.throwTheDice(fixed2);
    dice = turn.showDice().slice();
    actions.push({ turn: turnIdx + 1, type: "roll", roll: 3, dice: dice.slice() });

    // Score category using unmodified upstream ScoreOfThrow
    const evalObj = new ScoreOfThrow(dice);
    let chosenCi;
    if (agentDef.id === "baseline") {
      chosenCi = chooseGreedyCategory(evalObj, openMask).ci;
    } else {
      const sorted = dice.slice().sort((a, b) => a - b);
      const hi = HAND_INDEX.get(handKey(sorted));
      chosenCi = evaluateBestCategory(scoreTable[hi], openMask, upperSum, turnsRemaining).ci;
    }
    const category = CATEGORIES[chosenCi];
    const pts = evalObj.getSpecificScore(category);
    game.saveScore(category, pts);
    openMask ^= 1 << chosenCi;
    totalDecisions++;
    actions.push({ turn: turnIdx + 1, type: "score", category, points: pts });
  }

  const scores = {};
  const raw = game.getScores();
  for (const cat of CATEGORIES) {
    scores[cat] = raw[cat];
  }

  return {
    actions,
    scores,
    upperSum: game.calculateNumberThrows(),
    upperBonus: game.getBonus(),
    upperTotal: game.calculateUpperHalf(),
    lowerTotal: game.calculateLowerHalf(),
    totalScore: game.getTotalPoints(),
    decisions: totalDecisions,
    turns: CATEGORIES.length,
  };
}
