import { SpacePinballSim, DEFAULT_MAX_TICKS } from "./adapter.mjs";

/**
 * Simple baseline: full-charge plunger (150 ticks) + reactive flipper zone hold.
 */
export function solveBaseline(seed, maxTicks = DEFAULT_MAX_TICKS) {
  const sim = new SpacePinballSim(seed);
  const actions = [];
  let plungerHold = 0;
  let charging = false;

  while (sim.tick < maxTicks && !sim.isGameOver) {
    let tok = ".";
    if (charging) {
      if (plungerHold < 150) {
        tok = "P";
        plungerHold++;
      } else {
        tok = ".";
        charging = false;
        plungerHold = 0;
      }
    } else if (sim.isInPlungerLane && Math.abs(sim.ball.vel.y) < 40 && sim.ball.pos.y > 830) {
      tok = "P";
      charging = true;
      plungerHold = 1;
    } else {
      const b = sim.ball;
      const left = b.pos.y >= 740 && b.pos.x >= 110 && b.pos.x <= 305 && b.vel.y > -40;
      const right = b.pos.y >= 740 && b.pos.x >= 295 && b.pos.x <= 490 && b.vel.y > -40;
      if (left && right) tok = "LR";
      else if (left) tok = "L";
      else if (right) tok = "R";
    }
    sim.step(tok);
    actions.push(tok);
  }
  return { actions, sim };
}

/**
 * Heuristic value function for beam/lookahead evaluation (purely from real physics state).
 */
function evalState(sim, baseScore, baseDrains, baseDrops, baseHyper, baseFlipHits, baseBumpers) {
  const g = sim.gameState.getSnapshot();
  const s = sim.stats;
  const b = sim.ball;

  const dScore = g.score - baseScore;
  const dDrains = s.drains - baseDrains;
  const dDrops = s.drop_target_hits - baseDrops;
  const dHyper = s.hyperspace_uses - baseHyper;
  const dFlip = s.flipper_hits - baseFlipHits;
  const dBumper = s.bumper_hits - baseBumpers;

  let val = dScore * 1.0 - dDrains * 25000 + dDrops * 400 + dHyper * 1000 + dFlip * 40 + dBumper * 50;

  if (!sim.isGameOver) {
    const heightBonus = (900 - b.pos.y) * 0.65;
    const upVelBonus = b.vel.y < 0 ? Math.min(450, -b.vel.y * 0.35) : -Math.min(300, b.vel.y * 0.12);
    const dangerPenalty = b.pos.y > 835 && !sim.isInPlungerLane ? (b.pos.y - 835) * 28 : 0;
    val += heightBonus + upVelBonus - dangerPenalty;
  } else {
    val -= 100000;
  }
  return val;
}

/**
 * Sweep plunger hold durations whenever ball is resting in the plunger lane.
 */
function chooseBestPlunger(sim, remainingTicks) {
  const baseSnap = sim.snapshot();
  const baseScore = sim.score;
  const baseDrains = sim.stats.drains;
  const baseDrops = sim.stats.drop_target_hits;
  const baseHyper = sim.stats.hyperspace_uses;
  const baseFlip = sim.stats.flipper_hits;
  const baseBump = sim.stats.bumper_hits;

  const candidates = [132, 136, 140, 143, 146, 149, 150];
  let bestHold = 150;
  let bestVal = -Infinity;

  for (const hold of candidates) {
    if (hold >= remainingTicks) continue;
    sim.restore(baseSnap);
    for (let i = 0; i < hold; i++) sim.step("P");
    const rollout = Math.min(540, remainingTicks - hold);
    for (let i = 0; i < rollout; i++) {
      if (sim.isGameOver) break;
      const b = sim.ball;
      let tok = ".";
      if (b.pos.y >= 760 && b.vel.y > 0) {
        if (b.pos.x < 305) tok = "L";
        else if (b.pos.x < 500) tok = "R";
      }
      sim.step(tok);
    }
    const v = evalState(sim, baseScore, baseDrains, baseDrops, baseHyper, baseFlip, baseBump);
    if (v > bestVal) {
      bestVal = v;
      bestHold = hold;
    }
  }

  sim.restore(baseSnap);
  return bestHold;
}

/**
 * Beam/lookahead search over flipper timing when ball approaches the lower playfield.
 */
function chooseBestFlipperWindow(sim, remainingTicks, beamWidth = 5, horizonWindows = 3) {
  const baseSnap = sim.snapshot();
  const baseScore = sim.score;
  const baseDrains = sim.stats.drains;
  const baseDrops = sim.stats.drop_target_hits;
  const baseHyper = sim.stats.hyperspace_uses;
  const baseFlip = sim.stats.flipper_hits;
  const baseBump = sim.stats.bumper_hits;

  const actionPool = [
    { tok: ".", len: 6 },
    { tok: "L", len: 10 },
    { tok: "R", len: 10 },
    { tok: "LR", len: 10 },
    { tok: "L", len: 16 },
    { tok: "R", len: 16 },
  ];

  let beam = [{ snap: baseSnap, actions: [], score: 0 }];

  for (let depth = 0; depth < horizonWindows; depth++) {
    const nextBeam = [];
    for (const node of beam) {
      for (const act of actionPool) {
        const ticksLeft = remainingTicks - node.actions.length;
        if (ticksLeft <= 0) continue;
        const len = Math.min(act.len, ticksLeft);
        sim.restore(node.snap);
        for (let i = 0; i < len; i++) {
          if (sim.isGameOver) break;
          sim.step(act.tok);
        }
        const v = evalState(sim, baseScore, baseDrains, baseDrops, baseHyper, baseFlip, baseBump);
        const seq = node.actions.length === 0 ? [act] : [...node.actions, act];
        nextBeam.push({ snap: sim.snapshot(), actions: seq, score: v });
      }
    }
    if (nextBeam.length === 0) break;
    nextBeam.sort((a, b) => b.score - a.score);
    beam = nextBeam.slice(0, beamWidth);
  }

  sim.restore(baseSnap);
  if (beam.length === 0 || beam[0].actions.length === 0) {
    return { tok: ".", len: Math.min(6, remainingTicks) };
  }
  const first = beam[0].actions[0];
  return { tok: first.tok, len: Math.min(first.len, remainingTicks) };
}

/**
 * TAS-optimized solver combining plunger-charge sweep and beam/lookahead flipper search.
 */
export function solveTas(seed, maxTicks = DEFAULT_MAX_TICKS) {
  const sim = new SpacePinballSim(seed);
  const actions = [];

  while (sim.tick < maxTicks && !sim.isGameOver) {
    const rem = maxTicks - sim.tick;

    // 1. Plunger launch optimization when ball is resting in plunger lane
    if (sim.isInPlungerLane && Math.abs(sim.ball.vel.y) < 40 && sim.ball.pos.y > 830) {
      const hold = chooseBestPlunger(sim, rem);
      for (let i = 0; i < hold && sim.tick < maxTicks && !sim.isGameOver; i++) {
        sim.step("P");
        actions.push("P");
      }
      if (sim.tick < maxTicks && !sim.isGameOver) {
        sim.step(".");
        actions.push(".");
      }
      continue;
    }

    // 2. Active flipper beam search when ball is in lower playfield
    const b = sim.ball;
    if (!sim.isInPlungerLane && b.pos.y >= 670) {
      const chosen = chooseBestFlipperWindow(sim, rem, 5, 3);
      for (let i = 0; i < chosen.len && sim.tick < maxTicks && !sim.isGameOver; i++) {
        sim.step(chosen.tok);
        actions.push(chosen.tok);
      }
      continue;
    }

    // 3. Free flight in upper/mid playfield
    const stepLen = Math.min(4, rem);
    for (let i = 0; i < stepLen && sim.tick < maxTicks && !sim.isGameOver; i++) {
      sim.step(".");
      actions.push(".");
    }
  }

  return { actions, sim };
}
