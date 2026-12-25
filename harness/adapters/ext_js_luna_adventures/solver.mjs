import { cloneState, createState, step, getSummary } from "./adapter.mjs";

/**
 * Baseline solver: naive hold-right-dash with periodic jump tap every 32 ticks.
 * Zero lookahead, zero level inspection.
 */
export function solveBaseline(seed, maxTicks = 4000) {
  const s = createState(seed);
  const actions = [];
  for (let t = 0; t < maxTicks && !s.isEnded; t++) {
    const tok = (t % 32 === 0) ? "RDJ" : "RD";
    actions.push(tok);
    step(s, tok);
  }
  return { state: s, actions, summary: getSummary(s) };
}

/**
 * Greedy no-lookahead dash baseline (just holds RD, no jumping).
 */
export function solveBaselineNoJump(seed, maxTicks = 4000) {
  const s = createState(seed);
  const actions = [];
  for (let t = 0; t < maxTicks && !s.isEnded; t++) {
    actions.push("RD");
    step(s, "RD");
  }
  return { state: s, actions, summary: getSummary(s) };
}

function makeMacro(seq) {
  return seq;
}

// Generate candidate action macros of length `len`
function getCandidateMacros(state, len) {
  const macros = [];
  const grounded = state.luna.blockedDown;
  const fill = (first, rest, n) => {
    const arr = new Array(n);
    arr[0] = first;
    for (let i = 1; i < n; i++) arr[i] = rest;
    return arr;
  };

  // Always consider dashing right without jumping
  macros.push(fill("RD", "RD", len));

  if (grounded) {
    // Immediate jump + dash right
    macros.push(fill("RDJ", "RD", len));
    // Delayed jump timings within the macro window for pixel-accurate ledge clearing
    for (let d = 1; d < len; d++) {
      const arr = new Array(len);
      for (let i = 0; i < len; i++) arr[i] = i === d ? "RDJ" : "RD";
      macros.push(arr);
    }
    // Non-dash right & jump (useful for landing on narrow platforms or stomping)
    macros.push(fill("RJ", "R", len));
    macros.push(fill("R", "R", len));
    // Short stop/wait or step back to recover jump timing
    macros.push(fill("N", "N", len));
    macros.push(fill("LD", "LD", len));
    macros.push(fill("LDJ", "LD", len));
  } else {
    // Airborne steering: dash right, normal right, neutral, dash left
    macros.push(fill("R", "R", len));
    macros.push(fill("N", "N", len));
    macros.push(fill("LD", "LD", len));
    // Also allow mid-air landing-then-jump edge trigger
    if (len >= 2) {
      macros.push(fill("RD", "RDJ", len));
      const arr = fill("RD", "RD", len);
      arr[len - 1] = "RDJ";
      macros.push(arr);
    }
    // Reset jump edge if wasJumpPressed is true
    if (state.luna.wasJumpPressed) {
      macros.push(fill("RD", "RD", len));
    }
  }
  return macros;
}

function evalState(s, objMode) {
  if (s.hasWon) {
    // Strongly favor fastest win, then fewest damage, then most collectibles/defeats
    if (objMode === "score") {
      return (
        1e7 +
        s.itemsCollected * 5000 +
        s.drumsticksCollected * 3000 +
        s.foesDefeated * 2000 -
        s.damageTaken * 4000 -
        s.tick * 5
      );
    }
    return (
      1e7 -
      s.tick * 200 -
      s.damageTaken * 2000 +
      s.itemsCollected * 100 +
      s.foesDefeated * 50
    );
  }
  if (s.isEnded) return -1e9;

  // Non-terminal heuristic
  let score = s.luna.x * 10;
  // Bonus for staying higher when near pits (safe vertical margin)
  score += Math.max(0, 460 - s.luna.y) * 0.4;
  // Slight bonus for being grounded (jump readiness)
  if (s.luna.blockedDown) score += 20;
  // Penalize damage heavily (encourage clean 0-hit TAS)
  score -= s.damageTaken * (objMode === "score" ? 1200 : 1800);
  // Reward collectibles & foe defeats
  if (objMode === "score") {
    score += s.itemsCollected * 1600 + s.drumsticksCollected * 1200 + s.foesDefeated * 800;
  } else {
    // Speedrun mode: slight reward for drumstick (enables aggressive damage-free dashing)
    score += s.drumsticksCollected * 350 + s.itemsCollected * 120 + s.foesDefeated * 60;
  }
  return score;
}

/**
 * Receding-horizon beam search TAS solver.
 * Plans exact per-tick action sequences through cloneState()/step().
 */
export function solveTas(seed, opts = {}) {
  const beamWidth = opts.beamWidth ?? 24;
  const segLen = opts.segLen ?? 6;
  const maxTicks = opts.maxTicks ?? 3600;
  const objMode = opts.objMode ?? "speedrun"; // "speedrun" | "score"

  const root = createState(seed);
  let beam = [{ state: root, actions: [], score: evalState(root, objMode) }];
  let bestWin = null;
  let bestEver = beam[0];

  const maxSteps = Math.ceil(maxTicks / segLen);
  for (let stepIdx = 0; stepIdx < maxSteps; stepIdx++) {
    const nextMap = new Map();
    const candidates = [];

    for (const node of beam) {
      if (node.state.hasWon) {
        if (!bestWin || evalState(node.state, objMode) > evalState(bestWin.state, objMode)) {
          bestWin = node;
        }
        continue;
      }
      if (node.state.isEnded) continue;

      const macros = getCandidateMacros(node.state, segLen);
      for (const macro of macros) {
        const s2 = cloneState(node.state);
        const added = [];
        for (let i = 0; i < macro.length; i++) {
          step(s2, macro[i]);
          added.push(macro[i]);
          if (s2.isEnded) break;
        }
        if (s2.isEnded && !s2.hasWon) continue;

        const sc = evalState(s2, objMode);
        const fullActions = node.actions.concat(added);
        const cand = { state: s2, actions: fullActions, score: sc };

        if (s2.hasWon) {
          if (!bestWin || sc > evalState(bestWin.state, objMode)) {
            bestWin = cand;
          }
          continue;
        }

        // Spatial/state bucket dedup so beam stays diverse across heights, groundedness, and HP
        const bucketX = Math.floor(s2.luna.x / 18);
        const bucketY = Math.floor(s2.luna.y / 28);
        const bucketV = s2.luna.vy < -150 ? -1 : s2.luna.vy > 150 ? 1 : 0;
        const bucketG = s2.luna.blockedDown ? 1 : 0;
        const bucketHp = s2.health.hp;
        const bucketI = objMode === "score" ? s2.itemsCollected : 0;
        const key = `${bucketX},${bucketY},${bucketV},${bucketG},${bucketHp},${bucketI}`;
        const prev = nextMap.get(key);
        if (!prev || sc > prev.score) {
          nextMap.set(key, cand);
        }
      }
    }

    const deduped = Array.from(nextMap.values());
    deduped.sort((a, b) => b.score - a.score);
    beam = deduped.slice(0, beamWidth);

    if (beam.length > 0 && beam[0].score > bestEver.score) {
      bestEver = beam[0];
    }

    // In speedrun mode, once we have a valid win and all remaining beam states are strictly slower, stop
    if (bestWin && objMode === "speedrun") {
      if (beam.length === 0 || beam[0].state.tick >= bestWin.state.tick) {
        break;
      }
    }
    if (beam.length === 0) break;
  }

  const chosen = bestWin || bestEver;
  return {
    state: chosen.state,
    actions: chosen.actions,
    summary: getSummary(chosen.state),
    won: chosen.state.hasWon,
  };
}
