import * as h from "../core/hayao_bundle.mjs";
import {
  SMALL_FLAME_DT,
  SMALL_FLAME_MAX_TICKS,
  decodeSmallFlameAction,
  encodeSmallFlameActionStrings,
} from "../adapter.mjs";

function cloneState(s) {
  return {
    x: s.x,
    y: s.y,
    vx: s.vx,
    vy: s.vy,
    facing: s.facing,
    onGround: s.onGround,
    coyote: s.coyote,
    buffer: s.buffer,
    ramp: s.ramp,
    fuel: s.fuel,
    emberTaken: s.emberTaken.slice(),
    dead: s.dead,
    won: s.won,
    ticks: s.ticks,
  };
}

function stepAction(s, code, prevThrust) {
  const { moveX, thrustHeld } = decodeSmallFlameAction(code);
  const ev = h.stepFlame(
    s,
    { moveX, thrustHeld, thrustPressed: thrustHeld && !prevThrust },
    SMALL_FLAME_DT,
    h.SMALL_FLAME_MAP,
    h.DEFAULT_FLAME,
    h.EMBER_POINTS,
    h.GOAL_POINT,
  );
  return { ev, nextThrust: thrustHeld };
}

function beamSearchSmallFlame(seed, opts = {}) {
  const stepChunk = opts.stepChunk ?? 4;
  const beamWidth = opts.beamWidth ?? 450;
  const maxChunks = opts.maxChunks ?? 150;
  const requireGold = opts.requireGold ?? false;
  const targetGoal = h.GOAL_POINT;
  const cfg = h.DEFAULT_FLAME;

  // Waypoint-guided progress: climb bottom-to-top following the shaft geometry
  // Embers sit at (380,460), (580,340), (620,220), (500,140)
  // Goal sits at (500,100)
  const guide = (s) => {
    const cx = s.x + cfg.width / 2;
    const cy = s.y + cfg.height / 2;
    const distGoal = Math.hypot(cx - targetGoal.x, cy - targetGoal.y);
    let score = -distGoal * 1.1 - cy * 1.6 + s.fuel * (requireGold ? 340 : 120);
    // Bonus for each ember collected
    let embers = 0;
    for (let i = 0; i < s.emberTaken.length; i++) if (s.emberTaken[i]) embers++;
    score += embers * 95;
    // Slight preference for climbing speed
    score += -s.vy * 0.14;
    // Bonus for sitting near shaft center x=500 when high
    if (cy < 260) score -= Math.abs(cx - targetGoal.x) * 0.25;
    // Tiny deterministic tiebreak
    score += ((seed * 31 + s.ticks * 7) % 11) * 1e-4;
    return score;
  };

  let bestWin = null;
  let beam = [{
    state: h.smallFlameSpawn(cfg),
    prevThrust: false,
    actions: [],
    heuristic: 0,
  }];

  const actionsToTry = [0, 1, 2, 3, 4, 5];

  for (let c = 0; c < maxChunks; c++) {
    if (bestWin && (c + 1) * stepChunk > bestWin.ticks) break;
    const nextMap = new Map();

    for (const node of beam) {
      if (node.state.won || node.state.dead) continue;
      for (const code of actionsToTry) {
        const s = cloneState(node.state);
        let prevThrust = node.prevThrust;
        const added = [];
        let died = false;
        let won = false;
        for (let k = 0; k < stepChunk; k++) {
          const { ev, nextThrust } = stepAction(s, code, prevThrust);
          prevThrust = nextThrust;
          added.push(code);
          if (ev.died) { died = true; break; }
          if (ev.reachedGoal || s.won) { won = true; break; }
        }
        if (died) continue;
        if (won) {
          if (requireGold && s.fuel < 0.45) continue;
          const totalActions = node.actions.concat(added);
          if (
            !bestWin ||
            s.ticks < bestWin.ticks ||
            (s.ticks === bestWin.ticks && s.fuel > bestWin.fuel)
          ) {
            bestWin = { ticks: s.ticks, fuel: s.fuel, actions: totalActions };
          }
          continue;
        }
        // Spatial-fuel bucket dedup (keeps search diverse across lanes and fuel levels)
        const bx = Math.round(s.x / 18);
        const by = Math.round(s.y / 14);
        const bvx = Math.round(s.vx / 55);
        const bvy = Math.round(s.vy / 55);
        const bf = Math.round(s.fuel * 8);
        const key = `${bx},${by},${bvx},${bvy},${bf}`;
        const heuristic = guide(s);
        const existing = nextMap.get(key);
        if (!existing || heuristic > existing.heuristic) {
          nextMap.set(key, {
            state: s,
            prevThrust,
            actions: node.actions.concat(added),
            heuristic,
          });
        }
      }
    }

    if (nextMap.size === 0) break;
    const candidates = Array.from(nextMap.values());
    candidates.sort((a, b) => b.heuristic - a.heuristic);
    beam = candidates.slice(0, beamWidth);
  }

  return bestWin;
}

// Local frame-level trimming / refinement pass: try deleting segments or changing individual frames
// to squeeze out extra ticks while keeping won=true, deaths=0 (and gold fuel if requested).
function tightenSmallFlame(initialActions, requireGold = false) {
  let best = initialActions.slice();
  const evalSeq = (seq) => {
    const s = h.smallFlameSpawn(h.DEFAULT_FLAME);
    let prevThrust = false;
    for (let i = 0; i < seq.length; i++) {
      const { ev, nextThrust } = stepAction(s, seq[i], prevThrust);
      prevThrust = nextThrust;
      if (ev.died) return null;
      if (ev.reachedGoal || s.won) {
        if (requireGold && s.fuel < 0.45) return null;
        return { ticks: s.ticks, fuel: s.fuel, trimmed: seq.slice(0, i + 1) };
      }
    }
    return null;
  };

  let cur = evalSeq(best);
  if (!cur) return best;
  best = cur.trimmed;

  // Pass 1: try dropping small windows (length 8 -> 1) every few frames
  for (const win of [8, 4, 2, 1]) {
    let improved = true;
    while (improved) {
      improved = false;
      for (let i = 0; i + win < best.length; i += Math.max(1, Math.floor(win / 2))) {
        const cand = best.slice(0, i).concat(best.slice(i + win));
        const res = evalSeq(cand);
        if (res && res.ticks < cur.ticks) {
          best = res.trimmed;
          cur = res;
          improved = true;
          break;
        }
      }
    }
  }
  return best;
}

export function solveSmallFlame(agentId, seed) {
  const t0 = performance.now();
  if (agentId === "baseline_noop") {
    return {
      actions: new Array(SMALL_FLAME_MAX_TICKS).fill(0),
      elapsedSec: (performance.now() - t0) / 1000,
    };
  }
  if (agentId === "builtin_bot") {
    const bot = h.smallFlameDriveBot(h.DEFAULT_FLAME, SMALL_FLAME_MAX_TICKS);
    const actions = bot.frames.map((list) => encodeSmallFlameActionStrings(list));
    // Trim trailing noops after win frame so replay ends cleanly right at win
    const trimmed = actions.slice(0, Math.min(actions.length, bot.ticks));
    return {
      actions: trimmed,
      elapsedSec: (performance.now() - t0) / 1000,
    };
  }
  if (agentId === "tas_fast_gold") {
    // First search for fastest gold-medal clear (fuel >= 0.45)
    let best = beamSearchSmallFlame(seed, {
      stepChunk: 4,
      beamWidth: 650,
      maxChunks: 160,
      requireGold: true,
    });
    // Also try finer chunk=3
    const fine = beamSearchSmallFlame(seed, {
      stepChunk: 3,
      beamWidth: 750,
      maxChunks: 180,
      requireGold: true,
    });
    if (fine && (!best || fine.ticks < best.ticks || (fine.ticks === best.ticks && fine.fuel > best.fuel))) {
      best = fine;
    }
    // Fallback without gold requirement if somehow not found
    if (!best) {
      best = beamSearchSmallFlame(seed, {
        stepChunk: 4,
        beamWidth: 650,
        maxChunks: 160,
        requireGold: false,
      });
    }
    let actions = best ? best.actions : [];
    if (actions.length > 0) {
      actions = tightenSmallFlame(actions, Boolean(best && best.fuel >= 0.45));
    }
    return {
      actions,
      elapsedSec: (performance.now() - t0) / 1000,
    };
  }
  throw new Error(`Unknown small_flame agent: ${agentId}`);
}
