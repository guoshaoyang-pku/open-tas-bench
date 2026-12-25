import {
  PLATFORMER_LEVEL,
  PLATFORMER_HEIGHT,
  PLATFORMER_MAX_TICKS,
  createPlatformerSim,
} from "../adapter.mjs";

function isSolid(col, row) {
  const ch = PLATFORMER_LEVEL[row]?.[col];
  return ch === "#" || ch === "=";
}

function runAutopilot(params = {}) {
  const {
    wallOffset = 0.8,
    gapOffset = 0.6,
    holdSec = 0.45,
    cooldownSec = 0.1,
    highJumpZones = [],
  } = params;
  const sim = createPlatformerSim();
  const actions = [];
  let holdUntil = -1;

  for (let t = 0; t < PLATFORMER_MAX_TICKS; t++) {
    const s = sim.state;
    const now = s.time;
    let jump = false;

    if (now < holdUntil) {
      jump = true;
    } else if (now < holdUntil + cooldownSec) {
      jump = false;
    } else {
      const { x, y, vy } = s;
      const row = PLATFORMER_HEIGHT - 1 - Math.floor(y - 0.4);
      const grounded =
        Math.abs(vy) < 0.01 &&
        (isSolid(Math.floor(x - 0.3), row + 1) || isSolid(Math.floor(x + 0.3), row + 1));
      if (grounded) {
        const wall = isSolid(Math.floor(x + wallOffset), row);
        const gap = !isSolid(Math.floor(x + gapOffset), row + 1);
        const inZone = highJumpZones.some(([lo, hi]) => x >= lo && x <= hi);
        if (wall || gap || inZone) {
          holdUntil = now + holdSec;
          jump = true;
        }
      }
    }

    const mask = 2 | (jump ? 4 : 0); // right + optional jump
    actions.push(mask);
    if (sim.step(mask)) break;
  }
  return { actions, result: sim.result() };
}

export function solvePlatformer(agentId, seed) {
  const t0 = performance.now();

  if (agentId === "baseline_noop") {
    const actions = new Array(PLATFORMER_MAX_TICKS).fill(0);
    return { actions, elapsedSec: (performance.now() - t0) / 1000 };
  }

  if (agentId === "builtin_autopilot") {
    const { actions } = runAutopilot({
      wallOffset: 0.8,
      gapOffset: 0.6,
      holdSec: 0.45,
      cooldownSec: 0.1,
    });
    return { actions, elapsedSec: (performance.now() - t0) / 1000 };
  }

  // tas_speed_coins: optimize jump timing & coin-platform jump zones against exact physics
  let best = runAutopilot({
    wallOffset: 0.8,
    gapOffset: 0.6,
    holdSec: 0.45,
    cooldownSec: 0.1,
  });

  // Grid search core jump parameters + deterministic multi-start coin-zone exploration
  for (const wallOffset of [0.55, 0.7, 0.85, 1.0]) {
    for (const gapOffset of [0.45, 0.6, 0.75, 0.9]) {
      for (const holdSec of [0.22, 0.3, 0.38, 0.46]) {
        const cand = runAutopilot({
          wallOffset,
          gapOffset,
          holdSec,
          cooldownSec: 0.05,
        });
        if (
          cand.result.deaths === 0 &&
          (best.result.deaths > 0 || cand.result.score > best.result.score)
        ) {
          best = cand;
        }
      }
    }
  }

  // Also test curated upper-platform coin routes combined with fast jumps
  const zoneSets = [
    [[5, 7], [12, 14], [21, 24], [35, 38], [43, 46], [54, 57]],
    [[4.5, 6.5], [11.5, 13.5], [20.5, 22.5], [32, 34], [39, 41], [52, 54]],
    [[5, 6.2], [12.5, 13.5], [22, 23.2], [35.5, 37], [43.5, 45], [55, 56.5]],
    [[4, 5.5], [10.5, 12], [19.5, 21.5], [31, 33], [42, 44], [53, 55]],
    [[5.2, 6.2], [20.5, 22], [41.5, 43], [53.5, 55]],
    [[5.2, 6.2], [11.5, 13], [21, 22.5], [41.5, 43], [53.5, 55]],
    [[5, 6.5], [11.5, 13], [20, 21.5], [30, 31.5], [36, 37.5], [42.5, 44], [54, 55.5]],
    [[6, 8], [13, 15], [21, 23], [36, 38], [44, 46], [55, 57]],
  ];

  for (const highJumpZones of zoneSets) {
    for (const holdSec of [0.32, 0.42, 0.5]) {
      for (const gapOffset of [0.55, 0.75]) {
        const cand = runAutopilot({
          wallOffset: 0.75,
          gapOffset,
          holdSec,
          cooldownSec: 0.05,
          highJumpZones,
        });
        if (
          cand.result.deaths === 0 &&
          (best.result.deaths > 0 || cand.result.score > best.result.score)
        ) {
          best = cand;
        }
      }
    }
  }

  return { actions: best.actions, elapsedSec: (performance.now() - t0) / 1000 };
}
