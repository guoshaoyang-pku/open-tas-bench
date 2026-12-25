import { cloneState, createState, step, getSummary } from "./adapter.mjs";

const FULL_DASH_DX = 340 / 60; // 5.6666666667 px/tick at 60Hz

/**
 * Pure-dash (RD/RDJ) 1-tick beam search for theoretical-floor speedruns.
 * Maintains exact horizontal speed uptime (penalizing/forbidding wall bonks)
 * and zero damage / zero deaths. Among equal-tick wins, prefers higher score
 * (items collected, drumsticks, foes defeated).
 */
export function solvePureDashBeam(seed, opts = {}) {
  const beamWidth = opts.beamWidth ?? 256;
  const maxTicks = opts.maxTicks ?? 2750;
  const allowWallLoss = opts.allowWallLoss ?? false;
  const requireZeroDamage = opts.requireZeroDamage ?? true;

  const root = createState(seed);
  let beam = [{
    state: root,
    parent: null,
    tok: null,
    wallLossPx: 0,
    score: evalNode(root, 0),
  }];
  let bestWin = null;
  let bestProgress = beam[0];

  for (let t = 0; t < maxTicks; t++) {
    const nextMap = new Map();

    for (let bi = 0; bi < beam.length; bi++) {
      const node = beam[bi];
      const s = node.state;
      if (s.isEnded) continue;

      // Per-tick pure-dash action choices:
      // Always try RD. Also try RDJ when grounded (edge-triggered jump).
      const toks = s.luna.blockedDown ? ["RD", "RDJ"] : ["RD"];

      for (let ti = 0; ti < toks.length; ti++) {
        const tok = toks[ti];
        const s2 = cloneState(s);
        const prevX = s2.luna.x;
        step(s2, tok);

        if (s2.isEnded && !s2.hasWon) continue;
        if (requireZeroDamage && s2.damageTaken > 0) continue;

        const dx = s2.luna.x - prevX;
        const loss = Math.max(0, FULL_DASH_DX - dx);
        if (!allowWallLoss && loss > 1e-6) continue;

        const wallLossPx = node.wallLossPx + loss;
        const child = {
          state: s2,
          parent: node,
          tok,
          wallLossPx,
          score: evalNode(s2, wallLossPx),
        };

        if (s2.hasWon) {
          if (isBetterWin(child, bestWin)) {
            bestWin = child;
          }
          continue;
        }

        const bx = Math.round((s2.luna.x - 120) / 0.5);
        const by = Math.floor(s2.luna.y / 6);
        const bvy = s2.luna.vy < -220 ? -2 : s2.luna.vy < -40 ? -1 : s2.luna.vy > 220 ? 2 : s2.luna.vy > 40 ? 1 : 0;
        const bg = s2.luna.blockedDown ? 1 : 0;
        const bstar = s2.health.starUntilMs > s2.nowMs ? 1 : 0;
        const key = allowWallLoss
          ? `${bx},${by},${bvy},${bg},${bstar},${Math.floor(wallLossPx / 2)},${s2.itemsCollected}`
          : `${by},${bvy},${bg},${bstar},${s2.luna.wasJumpPressed ? 1 : 0}`;

        const prev = nextMap.get(key);
        if (!prev || child.score > prev.score) {
          nextMap.set(key, child);
        }
      }
    }

    const deduped = Array.from(nextMap.values());
    deduped.sort((a, b) => b.score - a.score);
    beam = deduped.slice(0, beamWidth);

    if (beam.length > 0 && beam[0].state.luna.x > bestProgress.state.luna.x) {
      bestProgress = beam[0];
    }

    if (bestWin) break;
    if (beam.length === 0) break;
  }

  const chosen = bestWin || bestProgress;
  const actions = reconstructActions(chosen);
  return {
    state: chosen.state,
    actions,
    summary: getSummary(chosen.state),
    won: chosen.state.hasWon,
    wallLossPx: chosen.wallLossPx,
  };
}

function reconstructActions(node) {
  const out = [];
  let cur = node;
  while (cur && cur.parent !== null) {
    out.push(cur.tok);
    cur = cur.parent;
  }
  out.reverse();
  return out;
}

function isBetterWin(a, b) {
  if (!b) return true;
  const sa = a.state;
  const sb = b.state;
  if (sa.tick !== sb.tick) return sa.tick < sb.tick;
  if (sa.damageTaken !== sb.damageTaken) return sa.damageTaken < sb.damageTaken;
  return computeScore(sa) > computeScore(sb);
}

function computeScore(s) {
  return (
    (s.hasWon ? 1000 : 0) +
    s.itemsCollected * 100 +
    s.drumsticksCollected * 150 +
    s.foesDefeated * 50 -
    s.damageTaken * 50 -
    s.deaths * 500
  );
}

function evalNode(s, wallLossPx, lastTok = "RD") {
  // Pure speedrun objective: maximize forward progress and minimize any horizontal loss.
  let sc = (s.luna.x - wallLossPx * 4.0) * 10;

  // Approach ownerY + 1 (423) smoothly in the final 550px so we trigger
  // the circular win radius (50px) at the earliest possible X (15230).
  const distToOwnerX = s.ownerX - s.luna.x;
  if (distToOwnerX < 550 && distToOwnerX > -80) {
    const dy = Math.abs((s.luna.y - 1) - s.ownerY);
    sc -= dy * 3.0;
  } else {
    sc += Math.max(0, 440 - s.luna.y) * 0.25;
  }

  // Strongly penalize non-dash ticks so the beam never trades time for items/foes
  if (lastTok && !lastTok.includes("RD")) sc -= 80;
  if (s.luna.blockedDown) sc += 15;
  // Tiny tie-breakers only (never outweigh even 1 tick of speed)
  sc += s.itemsCollected * 2 + s.drumsticksCollected * 3 + s.foesDefeated * 1;
  sc -= s.damageTaken * 10000;
  return sc;
}

/**
 * Fallback 1-tick wide beam allowing R/N/LD only if pure-dash beam fails to find a win.
 */
export function solveFullActionBeam(seed, opts = {}) {
  const beamWidth = opts.beamWidth ?? 256;
  const maxTicks = opts.maxTicks ?? 3200;
  const requireZeroDamage = opts.requireZeroDamage ?? true;

  const root = createState(seed);
  let beam = [{ state: root, parent: null, tok: null, wallLossPx: 0, score: evalNode(root, 0) }];
  let bestWin = null;
  let bestProgress = beam[0];

  for (let t = 0; t < maxTicks; t++) {
    const nextMap = new Map();
    for (let bi = 0; bi < beam.length; bi++) {
      const node = beam[bi];
      const s = node.state;
      if (s.isEnded) continue;

      const toks = s.luna.blockedDown
        ? ["RD", "RDJ", "R", "RJ", "N", "LD"]
        : ["RD", "R", "N", "LD"];

      for (let ti = 0; ti < toks.length; ti++) {
        const tok = toks[ti];
        const s2 = cloneState(s);
        const prevX = s2.luna.x;
        step(s2, tok);
        if (s2.isEnded && !s2.hasWon) continue;
        if (requireZeroDamage && s2.damageTaken > 0) continue;

        const dx = s2.luna.x - prevX;
        const wallLossPx = node.wallLossPx + Math.max(0, FULL_DASH_DX - dx);
        const child = { state: s2, parent: node, tok, wallLossPx, score: evalNode(s2, wallLossPx, tok) };

        if (s2.hasWon) {
          if (isBetterWin(child, bestWin)) bestWin = child;
          continue;
        }

        const bx = Math.floor(s2.luna.x / 6);
        const by = Math.floor(s2.luna.y / 12);
        const bvy = s2.luna.vy < -180 ? -2 : s2.luna.vy < -30 ? -1 : s2.luna.vy > 180 ? 2 : s2.luna.vy > 30 ? 1 : 0;
        const bg = s2.luna.blockedDown ? 1 : 0;
        const key = `${bx},${by},${bvy},${bg}`;
        const prev = nextMap.get(key);
        if (!prev || child.score > prev.score) {
          nextMap.set(key, child);
        }
      }
    }

    const deduped = Array.from(nextMap.values());
    deduped.sort((a, b) => b.score - a.score);
    beam = deduped.slice(0, beamWidth);

    if (beam.length > 0 && beam[0].state.luna.x > bestProgress.state.luna.x) {
      bestProgress = beam[0];
    }
    if (bestWin) break;
    if (beam.length === 0) break;
  }

  const chosen = bestWin || bestProgress;
  return {
    state: chosen.state,
    actions: reconstructActions(chosen),
    summary: getSummary(chosen.state),
    won: chosen.state.hasWon,
    wallLossPx: chosen.wallLossPx,
  };
}

/**
 * Local refinement pass: shift or remove jump ticks to maximize score (items/foes)
 * while never worsening tick count or introducing deaths/damage.
 */
export function refineScoreLocal(seed, baseActions, opts = {}) {
  const maxPasses = opts.maxPasses ?? 3;
  let bestActions = baseActions.slice();
  let bestState = evalActions(seed, bestActions);
  if (!bestState.hasWon) return { actions: bestActions, state: bestState, summary: getSummary(bestState), won: false };

  const targetTick = bestState.tick;

  for (let pass = 0; pass < maxPasses; pass++) {
    let improved = false;
    const jumpTicks = [];
    for (let i = 0; i < bestActions.length; i++) {
      if (bestActions[i].includes("J")) jumpTicks.push(i);
    }

    for (const jt of jumpTicks) {
      for (const delta of [-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6]) {
        const nt = jt + delta;
        if (nt < 0 || nt >= bestActions.length) continue;
        const cand = bestActions.slice();
        cand[jt] = "RD";
        cand[nt] = "RDJ";
        const st = evalActions(seed, cand);
        if (
          st.hasWon &&
          st.deaths === 0 &&
          st.damageTaken === 0 &&
          st.tick <= targetTick &&
          (st.tick < bestState.tick || computeScore(st) > computeScore(bestState))
        ) {
          bestActions = cand.slice(0, st.tick);
          bestState = st;
          improved = true;
          break;
        }
      }
    }

    for (const jt of jumpTicks) {
      if (jt >= bestActions.length || bestActions[jt] !== "RDJ") continue;
      const cand = bestActions.slice();
      cand[jt] = "RD";
      const st = evalActions(seed, cand);
      if (
        st.hasWon &&
        st.deaths === 0 &&
        st.damageTaken === 0 &&
        st.tick <= bestState.tick &&
        (st.tick < bestState.tick || computeScore(st) > computeScore(bestState))
      ) {
        bestActions = cand.slice(0, st.tick);
        bestState = st;
        improved = true;
      }
    }

    if (!improved) break;
  }

  return {
    actions: bestActions,
    state: bestState,
    summary: getSummary(bestState),
    won: bestState.hasWon,
  };
}

function evalActions(seed, actions) {
  const s = createState(seed);
  for (let i = 0; i < actions.length; i++) {
    step(s, actions[i]);
    if (s.isEnded) break;
  }
  return s;
}

/**
 * Exact tail BFS refinement from the last `tailLen` ticks of a winning run.
 * Finds the minimum-tick 0-damage win approaching the owner circle.
 */
export function refineTailBfs(seed, baseActions, opts = {}) {
  const tailLen = opts.tailLen ?? 100;
  const maxDt = opts.maxDt ?? tailLen + 30;
  const beamCap = opts.beamCap ?? 6000;
  const cut = Math.max(0, baseActions.length - tailLen);
  const prefix = baseActions.slice(0, cut);
  const sBase = evalActions(seed, prefix);
  if (sBase.isEnded) return { actions: baseActions, state: evalActions(seed, baseActions), summary: getSummary(evalActions(seed, baseActions)), won: true };

  let frontier = [{ s: sBase, acts: [] }];
  let bestWin = null;
  for (let dt = 0; dt < maxDt && !bestWin; dt++) {
    const next = new Map();
    for (let i = 0; i < frontier.length; i++) {
      const node = frontier[i];
      const toks = node.s.luna.blockedDown ? ["RD", "RDJ", "R", "N", "LD"] : ["RD", "R", "N", "LD"];
      for (let ti = 0; ti < toks.length; ti++) {
        const tok = toks[ti];
        const s2 = cloneState(node.s);
        step(s2, tok);
        if (s2.isEnded && !s2.hasWon) continue;
        if (s2.damageTaken > 0) continue;
        if (s2.luna.x > sBase.ownerX + 120) continue;
        if (s2.hasWon) {
          if (!bestWin || s2.tick < bestWin.s.tick || (s2.tick === bestWin.s.tick && computeScore(s2) > computeScore(bestWin.s))) {
            bestWin = { s: s2, acts: node.acts.concat([tok]) };
          }
          continue;
        }
        const k = `${Math.round(s2.luna.x)},${Math.round(s2.luna.y)},${Math.round(s2.luna.vy / 12)},${s2.luna.blockedDown ? 1 : 0}`;
        if (!next.has(k)) next.set(k, { s: s2, acts: node.acts.concat([tok]) });
      }
    }
    frontier = Array.from(next.values());
    if (frontier.length > beamCap) {
      frontier.sort((a, b) => {
        const da = Math.hypot(Math.max(0, (sBase.ownerX - 50) - a.s.luna.x), (a.s.luna.y - (sBase.ownerY + 1)) * 1.4);
        const db = Math.hypot(Math.max(0, (sBase.ownerX - 50) - b.s.luna.x), (b.s.luna.y - (sBase.ownerY + 1)) * 1.4);
        return da - db;
      });
      frontier = frontier.slice(0, beamCap);
    }
  }

  const baseState = evalActions(seed, baseActions);
  if (bestWin && (bestWin.s.tick < baseState.tick || (bestWin.s.tick === baseState.tick && computeScore(bestWin.s) > computeScore(baseState)))) {
    const full = prefix.concat(bestWin.acts);
    return { actions: full, state: bestWin.s, summary: getSummary(bestWin.s), won: true };
  }
  return { actions: baseActions, state: baseState, summary: getSummary(baseState), won: baseState.hasWon };
}

/**
 * Greedy cleanup: replace any redundant non-RD/RDJ tick with RD whenever doing so
 * strictly improves or preserves tick count while keeping deaths===0 and damage===0.
 */
export function refineDropNonDash(seed, baseActions) {
  let best = baseActions.slice();
  let bestState = evalActions(seed, best);
  for (let i = 0; i < best.length; i++) {
    if (best[i] === "RD" || best[i] === "RDJ") continue;
    const cand = best.slice();
    cand[i] = best[i].includes("J") ? "RDJ" : "RD";
    const st = evalActions(seed, cand);
    if (
      st.hasWon &&
      st.deaths === 0 &&
      st.damageTaken === 0 &&
      (st.tick < bestState.tick || (st.tick === bestState.tick && computeScore(st) >= computeScore(bestState)))
    ) {
      best = cand.slice(0, st.tick);
      bestState = st;
    }
  }
  return { actions: best, state: bestState, summary: getSummary(bestState), won: bestState.hasWon };
}

/**
 * Full v2 solver pipeline:
 *  1) Exact 0-wall-loss pure-dash 1-tick beam.
 *  2) Pure-dash 1-tick beam allowing minimal wall loss if needed.
 *  3) Full-action 1-tick beam fallback with strong continuous-dash preference.
 *  4) Exact tail BFS + redundant non-dash cleanup + local jump-timing score refinement.
 */
export function solveTasV2(seed, opts = {}) {
  const beamWidth = opts.beamWidth ?? 256;
  const maxTicks = opts.maxTicks ?? 2800;

  let res = solvePureDashBeam(seed, { beamWidth, maxTicks, allowWallLoss: false, requireZeroDamage: true });
  let stage = "pure_dash_zero_loss";

  if (!res.won) {
    res = solvePureDashBeam(seed, { beamWidth, maxTicks, allowWallLoss: true, requireZeroDamage: true });
    stage = "pure_dash_allow_loss";
  }

  if (!res.won) {
    res = solveFullActionBeam(seed, { beamWidth, maxTicks: 3400, requireZeroDamage: true });
    stage = "full_action_1tick";
  }

  let cur = res;
  if (cur.won) {
    cur = refineTailBfs(seed, cur.actions, { tailLen: 100, beamCap: 6000 });
    cur = refineDropNonDash(seed, cur.actions);
    cur = refineScoreLocal(seed, cur.actions, { maxPasses: 2 });
  }

  return {
    state: cur.state,
    actions: cur.actions,
    summary: cur.summary,
    won: cur.won,
    stage,
    beamWidth,
  };
}
