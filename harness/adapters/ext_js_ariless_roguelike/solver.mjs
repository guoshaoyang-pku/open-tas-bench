import { createGame } from "./core/runtime/executor.mjs";
import {
  CARD_COSTS,
  SELF_OR_AOE,
  MAX_TURNS,
  MAX_ACTIONS_PER_TURN,
  getLegalActions,
  replayEpisode,
  computeFinalScore,
} from "./adapter.mjs";

export function solveBaselineFirstCardGreedy(cfg) {
  const g = createGame({
    seed: cfg.rng_seed,
    heroClass: cfg.heroClass,
    enemyType: cfg.enemyType,
  });
  const actions = [];
  for (let t = 0; t < MAX_TURNS && !g.getState().isOver; t++) {
    let plays = 0;
    while (!g.getState().isOver && plays++ < MAX_ACTIONS_PER_TURN) {
      const s = g.getState();
      const stunned = s.hero.statuses.some(st => st.name === "stun" && st.stacks > 0);
      if (stunned) break;
      const living = s.enemies.filter(e => e.state !== "dead");
      if (living.length === 0) break;
      const affordable = s.hero.hand.filter(c => (CARD_COSTS[c] ?? 99) <= s.hero.energy);
      if (affordable.length === 0) break;
      const cardId = affordable[0];
      if (SELF_OR_AOE.has(cardId)) {
        actions.push(cardId);
        g.playCard(cardId, "");
      } else {
        actions.push(`${cardId}@${living[0].id}`);
        g.playCard(cardId, living[0].id);
      }
    }
    if (!g.getState().isOver) {
      actions.push("END");
      g.endTurn();
    }
  }
  return actions;
}

function evalHeuristic(s) {
  if (s.isOver) {
    if (s.winner === "hero") return 100000 + s.hero.hp * 200 - s.turn * 300;
    const totalEnemyHp = s.enemies.reduce((acc, e) => acc + (e.state === "dead" ? 0 : e.hp), 0);
    return -100000 - totalEnemyHp * 500;
  }
  const living = s.enemies.filter(e => e.state !== "dead");
  const totalEnemyHp = living.reduce((acc, e) => acc + e.hp, 0);
  const deadCount = s.enemies.filter(e => e.state === "dead").length;
  const heroDef = s.hero.statuses.find(st => st.name === "defend")?.stacks ?? 0;
  const heroBleed = s.hero.statuses.find(st => st.name === "bleed")?.stacks ?? 0;
  const enemyBleed = living.reduce((acc, e) => acc + (e.statuses.find(st => st.name === "bleed")?.stacks ?? 0), 0);
  const enemyVuln = living.reduce((acc, e) => acc + (e.statuses.find(st => st.name === "vulnerable")?.stacks ?? 0), 0);
  const charges = s.hero.chargeStacks ?? 0;
  const necroAlive = living.some(e => e.enemyType === "necromancer");
  return (
    s.hero.hp * 32 +
    heroDef * 16 -
    heroBleed * 28 -
    totalEnemyHp * 22 +
    enemyBleed * 15 +
    enemyVuln * 18 +
    charges * 14 +
    deadCount * 40 -
    (necroAlive ? 60 : 0) -
    s.turn * 10
  );
}

export function solveTasBeamPlanner(cfg, opts = {}) {
  const beamWidth = opts.beamWidth ?? 48;
  const maxIntraExpand = opts.maxIntraExpand ?? 140;
  const initState = createGame({
    seed: cfg.rng_seed,
    heroClass: cfg.heroClass,
    enemyType: cfg.enemyType,
  }).getState();

  let beam = [{ actions: [], state: initState, h: evalHeuristic(initState) }];
  let bestWin = null;
  let bestAny = { actions: [], state: initState, score: computeFinalScore(initState) };

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const nextTurnStates = new Map();
    for (const node of beam) {
      if (node.state.isOver) {
        const sc = computeFinalScore(node.state);
        if (node.state.winner === "hero" && (!bestWin || sc > bestWin.score)) {
          bestWin = { actions: node.actions, state: node.state, score: sc };
        }
        if (sc > bestAny.score) bestAny = { actions: node.actions, state: node.state, score: sc };
        continue;
      }

      const stack = [{ actions: node.actions, depth: 0 }];
      const seenIntra = new Set();
      let expanded = 0;
      while (stack.length > 0 && expanded++ < maxIntraExpand) {
        const cur = stack.pop();
        const curState = replayEpisode(cfg, cur.actions).state;
        if (curState.isOver) {
          const sc = computeFinalScore(curState);
          if (curState.winner === "hero" && (!bestWin || sc > bestWin.score)) {
            bestWin = { actions: cur.actions, state: curState, score: sc };
          }
          if (sc > bestAny.score) bestAny = { actions: cur.actions, state: curState, score: sc };
          continue;
        }
        const sig = JSON.stringify([
          curState.hero.hp,
          curState.hero.energy,
          curState.hero.statuses,
          curState.hero.chargeStacks ?? 0,
          curState.hero.rageStacks ?? 0,
          curState.hero.formState,
          curState.enemies.map(e => [e.id, e.hp, e.state, e.statuses]),
        ]);
        if (seenIntra.has(sig)) continue;
        seenIntra.add(sig);

        const legals = getLegalActions(curState);
        for (const a of legals) {
          if (a === "END") {
            const endActs = [...cur.actions, "END"];
            const endState = replayEpisode(cfg, endActs).state;
            if (endState.isOver) {
              const sc = computeFinalScore(endState);
              if (endState.winner === "hero" && (!bestWin || sc > bestWin.score)) {
                bestWin = { actions: endActs, state: endState, score: sc };
              }
              if (sc > bestAny.score) bestAny = { actions: endActs, state: endState, score: sc };
              continue;
            }
            const endSig = JSON.stringify([
              endState.turn,
              endState.hero.hp,
              endState.hero.statuses,
              endState.hero.chargeStacks ?? 0,
              endState.hero.rageStacks ?? 0,
              endState.hero.formState,
              endState.enemies.map(e => [e.id, e.hp, e.state, e.statuses, !!e.raisedOnce, e.empowered ?? 0]),
            ]);
            const h = evalHeuristic(endState);
            const prev = nextTurnStates.get(endSig);
            if (!prev || h > prev.h) {
              nextTurnStates.set(endSig, { actions: endActs, state: endState, h });
            }
          } else if (cur.depth < MAX_ACTIONS_PER_TURN) {
            stack.push({ actions: [...cur.actions, a], depth: cur.depth + 1 });
          }
        }
      }
    }

    if (bestWin && turn >= bestWin.state.turn + 2) break;
    beam = Array.from(nextTurnStates.values())
      .sort((a, b) => b.h - a.h)
      .slice(0, beamWidth);
    if (beam.length === 0) break;
  }

  return (bestWin ?? bestAny).actions;
}
