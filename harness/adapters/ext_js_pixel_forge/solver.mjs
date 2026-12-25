import { createSim, cloneSim, decodeAction, runLevel } from "./adapter.mjs";
import { TILE } from "./core/engine/math/fixed.mjs";

export function solveBaseline(levelId, maxTicks = 1800) {
  const actions = [];
  for (let t = 0; t < maxTicks; t++) {
    const phase = t % 28;
    actions.push(phase < 14 ? "RBA" : "RB");
  }
  return actions;
}

const MACRO_ACTIONS = [
  "RB",
  "RBA",
  "R",
  "RA",
  "D",
  "LB",
  "LBA",
];

function heuristic(sim, goalX, goalY) {
  const p = sim.player;
  const distX = (goalX - p.x) / 4096;
  const distY = Math.abs(goalY - p.y) / 4096;
  const vxPx = p.vx / 4096;
  let h = -distX * 2.5 - distY * 0.22 + vxPx * 3.0 + sim.coins * 1.5 + p.powerTier * 4.0;
  if (p.pipeFrames > 0) h += 160;
  const yTiles = p.y / TILE;
  if (yTiles > 23.5) h -= (yTiles - 23.5) * 40;
  return h;
}

function bucketKey(sim) {
  const p = sim.player;
  const bx = Math.floor(p.x / (4096 * 10));
  const by = Math.floor(p.y / (4096 * 10));
  const bvx = Math.floor(p.vx / 2560);
  const bvy = Math.floor(p.vy / 3072);
  const gr = p.grounded ? 1 : 0;
  const pf = p.pipeFrames > 0 ? p.pipePhase : 0;
  return `${bx},${by},${bvx},${bvy},${gr},${pf},${p.powerTier}`;
}

export function solveTasBeam(levelId, opts = {}) {
  const beamWidth = opts.beamWidth ?? 110;
  const macroLen = opts.macroLen ?? 6;
  const maxSteps = opts.maxSteps ?? 160; // 160 * 6 = 960 ticks max
  const t0 = performance.now();

  const { sim: initSim, area } = createSim(levelId);
  const goalX = area.goalTx * TILE + TILE / 2;
  const goalY = area.goalTy * TILE + TILE / 2;

  let evals = 0;
  let bestClear = null;
  let bestProgressNode = {
    sim: initSim,
    prevMask: 0,
    actions: [],
    score: heuristic(initSim, goalX, goalY),
  };

  let beam = [bestProgressNode];

  for (let step = 0; step < maxSteps; step++) {
    if (bestClear && step * macroLen > bestClear.ticks + 12) break;

    const buckets = new Map();

    for (let bi = 0; bi < beam.length; bi++) {
      const node = beam[bi];
      const choices = node.sim.player.pipeFrames > 0 ? ["RB"] : MACRO_ACTIONS;

      for (let ai = 0; ai < choices.length; ai++) {
        const act = choices[ai];
        const s = cloneSim(node.sim);
        let pm = node.prevMask;
        let clearedHere = false;
        let deadHere = false;
        const added = [];

        for (let k = 0; k < macroLen; k++) {
          const { input, mask } = decodeAction(act, pm);
          pm = mask;
          s.step(input);
          evals++;
          added.push(act);
          if (s.deaths > 0) {
            deadHere = true;
            break;
          }
          if (s.cleared) {
            clearedHere = true;
            break;
          }
        }

        if (deadHere) continue;

        if (clearedHere) {
          const totalTicks = node.actions.length + added.length;
          if (!bestClear || totalTicks < bestClear.ticks || (totalTicks === bestClear.ticks && s.score > bestClear.score)) {
            bestClear = {
              ticks: totalTicks,
              score: s.score,
              coins: s.coins,
              actions: node.actions.concat(added),
            };
          }
          continue;
        }

        const sc = heuristic(s, goalX, goalY);
        const key = bucketKey(s);
        const existing = buckets.get(key);
        if (!existing || sc > existing.score) {
          const cand = {
            sim: s,
            prevMask: pm,
            actions: node.actions.concat(added),
            score: sc,
          };
          buckets.set(key, cand);
          if (s.player.x > bestProgressNode.sim.player.x) {
            bestProgressNode = cand;
          }
        }
      }
    }

    if (buckets.size === 0) break;
    const arr = Array.from(buckets.values());
    arr.sort((a, b) => b.score - a.score);

    const keepMain = Math.floor(beamWidth * 0.72);
    const selected = arr.slice(0, keepMain);
    if (arr.length > keepMain) {
      const byPipeOrX = arr.slice(keepMain).sort((a, b) => {
        const pa = a.sim.player.pipeFrames > 0 ? 1 : 0;
        const pb = b.sim.player.pipeFrames > 0 ? 1 : 0;
        if (pa !== pb) return pb - pa;
        return b.sim.player.x - a.sim.player.x;
      });
      for (let i = 0; i < byPipeOrX.length && selected.length < beamWidth; i++) {
        selected.push(byPipeOrX[i]);
      }
    }
    beam = selected;
  }

  const rawActions = bestClear ? bestClear.actions : bestProgressNode.actions;
  const rawTicks = bestClear ? bestClear.ticks : bestProgressNode.actions.length;

  let finalActions = rawActions;
  let tightenSaved = 0;
  if (bestClear) {
    finalActions = tightenActions(levelId, rawActions);
    tightenSaved = rawActions.length - finalActions.length;
  }

  const searchElapsedSec = +((performance.now() - t0) / 1000).toFixed(3);
  return {
    actions: finalActions,
    raw_beam_ticks: rawTicks,
    tighten_saved_ticks: tightenSaved,
    cleared: Boolean(bestClear),
    search_evals: evals,
    search_elapsed_sec: searchElapsedSec,
  };
}

function tightenActions(levelId, actions) {
  let best = actions.slice();
  let bestRes = runLevel(levelId, best, { stopOnClear: true, stopOnDeath: true });
  if (!bestRes.cleared || bestRes.deaths > 0) return actions;
  let bestTicks = bestRes.ticks;
  best = best.slice(0, bestTicks);

  for (const win of [4, 2, 1]) {
    let passes = 0;
    let improved = true;
    while (improved && passes < 8) {
      improved = false;
      passes++;
      for (let i = 0; i + win < best.length; i += Math.max(1, win * 2)) {
        const cand = best.slice(0, i).concat(best.slice(i + win));
        const res = runLevel(levelId, cand, { stopOnClear: true, stopOnDeath: true });
        if (res.cleared && res.deaths === 0 && res.ticks < bestTicks) {
          best = cand.slice(0, res.ticks);
          bestTicks = res.ticks;
          improved = true;
          break;
        }
      }
    }
  }
  return best;
}
