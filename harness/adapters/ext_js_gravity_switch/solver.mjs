import { authoredScheduleToTicks, simulateSchedule, TICK_RATE_HZ } from "./adapter.mjs";

const DIRS = ["up", "down", "left", "right"];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isBetter(cand, best) {
  if (!cand.solved) return false;
  if (!best.solved) return true;
  if (cand.total_ticks !== best.total_ticks) return cand.total_ticks < best.total_ticks;
  return cand.move_count < best.move_count;
}

function cloneSched(s) {
  return s.map((x) => ({ tick: x.tick, direction: x.direction }));
}

function normalizeSched(s) {
  const out = s
    .map((x) => ({ tick: Math.max(0, Math.round(x.tick)), direction: x.direction }))
    .sort((a, b) => a.tick - b.tick);
  // Deduplicate exact same tick (keep last) and consecutive duplicate dirs
  const dedup = [];
  for (const step of out) {
    if (dedup.length > 0 && dedup[dedup.length - 1].tick === step.tick) {
      dedup[dedup.length - 1] = step;
    } else if (dedup.length === 0 || dedup[dedup.length - 1].direction !== step.direction) {
      dedup.push(step);
    }
  }
  return dedup;
}

export function solveBaseline(level) {
  const schedule = authoredScheduleToTicks(level.solution);
  const res = simulateSchedule(level, schedule, 2400, true);
  return { ...res, evals: 1 };
}

export function solveTasTiming(level, seed = 42) {
  const rng = mulberry32(seed + level.id * 997);
  let evals = 0;

  function evaluate(sched, maxTicks) {
    evals++;
    return simulateSchedule(level, sched, maxTicks, false);
  }

  let bestSched = normalizeSched(authoredScheduleToTicks(level.solution));
  let bestRes = evaluate(bestSched, 2400);
  if (!bestRes.solved) {
    const full = simulateSchedule(level, bestSched, 2400, true);
    return { ...full, evals };
  }

  const tryCandidate = (candSched) => {
    const norm = normalizeSched(candSched);
    if (norm.length === 0) return false;
    const cap = Math.min(2400, bestRes.total_ticks + 1);
    const res = evaluate(norm, cap);
    if (isBetter(res, bestRes)) {
      bestSched = norm;
      bestRes = res;
      return true;
    }
    return false;
  };

  // Stage 1: Coarse-to-fine coordinate descent on each flip tick
  const steps = [120, 60, 30, 15, 8, 4, 2, 1];
  for (const step of steps) {
    let improved = true;
    let guard = 0;
    while (improved && guard++ < 40) {
      improved = false;
      for (let i = 0; i < bestSched.length; i++) {
        // Prefer pulling earlier first, then slightly later
        for (const delta of [-step, step]) {
          const next = cloneSched(bestSched);
          const nt = next[i].tick + delta;
          if (nt < 0 || nt >= bestRes.total_ticks) continue;
          next[i].tick = nt;
          if (tryCandidate(next)) {
            improved = true;
            break;
          }
        }
      }
    }
  }

  // Stage 2: Redundant flip pruning
  for (let i = bestSched.length - 1; i >= 0; i--) {
    if (bestSched.length <= 1) break;
    const next = bestSched.filter((_, idx) => idx !== i);
    if (tryCandidate(next)) {
      i = Math.min(i, bestSched.length - 1);
    }
  }

  // Stage 3: Pairwise coupled shifts
  const pairSteps = [30, 15, 6, 2, 1];
  for (const d of pairSteps) {
    let improved = true;
    let guard = 0;
    while (improved && guard++ < 12) {
      improved = false;
      for (let i = 0; i < bestSched.length - 1; i++) {
        const patterns = [
          [-d, -d],
          [-d, d],
          [d, -d],
          [-d, 0],
          [0, -d],
        ];
        for (const [di, dj] of patterns) {
          const next = cloneSched(bestSched);
          next[i].tick = Math.max(0, next[i].tick + di);
          next[i + 1].tick = Math.max(0, next[i + 1].tick + dj);
          if (tryCandidate(next)) {
            improved = true;
            break;
          }
        }
      }
    }
  }

  // Stage 4: Extra redirect-flip insertion search (coarse scan)
  const insertStride = Math.max(15, Math.floor(bestRes.total_ticks / 18));
  let inserted = true;
  let insertRounds = 0;
  while (inserted && insertRounds++ < 2) {
    inserted = false;
    const baseBest = cloneSched(bestSched);
    const limitTick = bestRes.total_ticks - 10;
    for (let t = 0; t < limitTick; t += insertStride) {
      for (const dir of DIRS) {
        const next = cloneSched(baseBest);
        next.push({ tick: t, direction: dir });
        if (tryCandidate(next)) {
          inserted = true;
        }
      }
    }
    if (inserted) {
      // Polish after insertion
      for (const step of [30, 10, 4, 2, 1]) {
        let imp = true;
        let g = 0;
        while (imp && g++ < 25) {
          imp = false;
          for (let i = 0; i < bestSched.length; i++) {
            for (const delta of [-step, step]) {
              const next = cloneSched(bestSched);
              const nt = next[i].tick + delta;
              if (nt < 0 || nt >= bestRes.total_ticks) continue;
              next[i].tick = nt;
              if (tryCandidate(next)) {
                imp = true;
                break;
              }
            }
          }
        }
      }
    }
  }

  // Stage 5: Deterministic random-restart timing jitter (1200 evals)
  for (let trial = 0; trial < 1200; trial++) {
    const next = cloneSched(bestSched);
    const k = 1 + Math.floor(rng() * Math.min(3, next.length));
    const maxMag = trial < 400 ? 60 : trial < 800 ? 20 : 6;
    for (let m = 0; m < k; m++) {
      const idx = Math.floor(rng() * next.length);
      const delta = Math.floor((rng() * 2 - 1) * maxMag);
      next[idx].tick = Math.max(0, Math.min(bestRes.total_ticks - 1, next[idx].tick + delta));
    }
    tryCandidate(next);
  }

  // Stage 6: Final exact 1-tick polish pass
  let improved = true;
  let guard = 0;
  while (improved && guard++ < 50) {
    improved = false;
    for (let i = 0; i < bestSched.length; i++) {
      for (let delta = -12; delta <= 12; delta++) {
        if (delta === 0) continue;
        const next = cloneSched(bestSched);
        const nt = next[i].tick + delta;
        if (nt < 0 || nt >= bestRes.total_ticks) continue;
        next[i].tick = nt;
        if (tryCandidate(next)) {
          improved = true;
        }
      }
    }
  }

  // Stage 7: Final redundant-flip check after all timing edits
  for (let i = bestSched.length - 1; i >= 0; i--) {
    if (bestSched.length <= 1) break;
    const next = bestSched.filter((_, idx) => idx !== i);
    if (tryCandidate(next)) {
      i = Math.min(i, bestSched.length - 1);
    }
  }

  // Verify with full state recording
  const finalRes = simulateSchedule(level, bestSched, 2400, true);
  return { ...finalRes, evals };
}
