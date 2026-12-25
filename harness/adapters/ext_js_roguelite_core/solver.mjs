import {
  MAX_TEAM_SIZE,
  computeTeamTraits,
  deriveSeed,
  enterNode,
  mulberry32,
  startRun,
} from "./core/index.mjs";
import { applyAction, scoreState, teamHpStats } from "./adapter.mjs";

/**
 * Exact upstream greedy policy (from src/sim/simulateRun.ts), emitting
 * canonical replay action tokens.
 */
export function solveBaselineGreedy(seed, data, starterSpeciesId) {
  let state = startRun(data, starterSpeciesId, seed, "normal");
  const policyRng = mulberry32(deriveSeed(seed, "policy"));
  const actions = [];
  let guard = 0;

  const push = (act) => {
    actions.push(act);
    state = applyAction(state, data, act);
  };

  while (state.phase !== "victory" && state.phase !== "game-over" && guard++ < 500) {
    if (state.phase === "map") {
      const current = state.map.nodes.find((n) => n.id === state.currentNodeId);
      const accessible = (current?.next ?? [])
        .map((id) => state.map.nodes.find((n) => n.id === id))
        .filter(Boolean);
      if (accessible.length === 0) throw new Error("No accessible nodes");

      const hpRatio = teamHpStats(state, data).hpRatio;
      const prefer = (t) => accessible.find((n) => n.type === t);
      let chosen = null;
      if (hpRatio < 0.6) chosen = prefer("heal") ?? null;
      if (!chosen && state.team.length < 5) {
        chosen = prefer("recruit") ?? prefer("rare") ?? null;
      }
      chosen =
        chosen ??
        prefer("battle") ??
        prefer("rival") ??
        prefer("recruit") ??
        prefer("rare") ??
        prefer("trade") ??
        prefer("item") ??
        accessible[0];
      push(`N:${chosen.id}`);
    } else if (state.phase === "encounter") {
      const enc = state.encounter;
      if (enc.kind === "recruit") {
        if (state.team.length < MAX_TEAM_SIZE) {
          let bestIdx = 0;
          for (let i = 1; i < enc.options.length; i++) {
            if (enc.options[i].level > enc.options[bestIdx].level) bestIdx = i;
          }
          push(`R:${bestIdx}`);
        } else {
          push("R:skip");
        }
      } else if (enc.kind === "rare") {
        push(state.team.length < MAX_TEAM_SIZE ? "A:1" : "A:0");
      } else if (enc.kind === "trade") {
        let lowest = state.team[0];
        for (const u of state.team) {
          if (u.level < lowest.level) lowest = u;
        }
        if (lowest.level + 1 < enc.offer.level) {
          push(`T:${lowest.uid}`);
        } else {
          push("T:skip");
        }
      } else if (enc.kind === "item") {
        const pickIdx = Math.floor(policyRng() * enc.options.length);
        push(`I:${pickIdx}`);
        const free = state.team.find((u) => u.itemId === null);
        const itemId = state.inventory[0];
        if (free && itemId !== undefined) {
          push(`Q:${free.uid}:${itemId}`);
        }
      } else {
        push("D");
      }
    } else if (state.phase === "digivolve") {
      push(`E:${state.digivolveQueue[0].options[0]}`);
    } else {
      throw new Error(`Unexpected phase: ${state.phase}`);
    }
  }
  return actions;
}

/**
 * Generates fast, high-leverage equip actions for any unequipped inventory items
 * (and optional upgrades when inventory has spare items).
 */
function buildEquipCandidates(state, data) {
  const candidates = [{ state, acts: [] }];
  if (state.inventory.length === 0) return candidates;

  // Greedily equip free slots in order of priority: highest level alive units.
  const freeUnits = state.team
    .map((u, idx) => ({ u, idx }))
    .filter(({ u }) => u.itemId === null)
    .sort((a, b) => (b.u.currentHp > 0 ? 1 : 0) - (a.u.currentHp > 0 ? 1 : 0) || b.u.level - a.u.level);

  if (freeUnits.length > 0) {
    // Try equipping each distinct available item on the top free unit
    const uniqueInv = [...new Set(state.inventory)];
    const bestUnit = freeUnits[0].u;
    for (const itemId of uniqueInv) {
      const act = `Q:${bestUnit.uid}:${itemId}`;
      let s1 = applyAction(state, data, act);
      const acts = [act];
      // Fill remaining free slots deterministically
      for (let k = 1; k < freeUnits.length && s1.inventory.length > 0; k++) {
        const nextU = freeUnits[k].u;
        const nextItem = s1.inventory[0];
        const act2 = `Q:${nextU.uid}:${nextItem}`;
        s1 = applyAction(s1, data, act2);
        acts.push(act2);
      }
      candidates.push({ state: s1, acts });
    }
  } else {
    // Consider swapping one distinct inventory item onto the frontliner
    const uniqueInv = [...new Set(state.inventory)];
    const lead = state.team[0];
    if (lead) {
      for (const itemId of uniqueInv) {
        if (itemId === lead.itemId) continue;
        const act = `Q:${lead.uid}:${itemId}`;
        candidates.push({ state: applyAction(state, data, act), acts: [act] });
      }
    }
  }
  return candidates;
}

/**
 * Before a combat node, evaluate team lead permutations and item assignments
 * against the deterministic battle result to maximize victory + post-battle HP
 * + alive count - rounds.
 */
function optimizeBeforeCombat(baseState, data, nodeId) {
  const equipCands = buildEquipCandidates(baseState, data);
  let best = null;

  const evalCandidate = (prepState, prepActs) => {
    const enterAct = `N:${nodeId}`;
    const afterEnter = enterNode(prepState, data, nodeId);
    const enc = afterEnter.encounter;
    const isWin = enc && (enc.kind === "battle" || enc.kind === "rival" || enc.kind === "boss") && enc.result.winner === "player";
    const stats = teamHpStats(afterEnter, data);
    const rounds = enc?.result?.rounds ?? 99;
    const metric =
      (isWin ? 1_000_000 : 0) +
      stats.alive * 50_000 +
      Math.round(stats.hpRatio * 100_000) +
      stats.sumLevels * 500 -
      rounds * 10;

    if (!best || metric > best.metric) {
      best = {
        metric,
        isWin,
        state: afterEnter,
        acts: [...prepActs, enterAct],
      };
    }
  };

  for (const ec of equipCands) {
    // 1) Current order
    evalCandidate(ec.state, ec.acts);

    // 2) Try bringing each alive unit index (1..n-1) to slot 0
    const n = ec.state.team.length;
    for (let i = 1; i < n; i++) {
      if (ec.state.team[i].currentHp <= 0) continue;
      const act = `O:${i}:0`;
      const reordered = applyAction(ec.state, data, act);
      evalCandidate(reordered, [...ec.acts, act]);
    }

    // 3) If team >= 3, also try a couple of secondary front-slot swaps
    if (n >= 3) {
      for (let i = 2; i < n; i++) {
        if (ec.state.team[i].currentHp <= 0) continue;
        const act1 = `O:${i}:1`;
        const s1 = applyAction(ec.state, data, act1);
        evalCandidate(s1, [...ec.acts, act1]);
      }
      // Reversed order (sometimes optimal when weak units soak/avoid bad opener)
      const revActs = [];
      let sr = ec.state;
      for (let i = 0; i < Math.floor(n / 2); i++) {
        const from = n - 1 - i;
        const act1 = `O:${from}:${i}`;
        sr = applyAction(sr, data, act1);
        revActs.push(act1);
      }
      evalCandidate(sr, [...ec.acts, ...revActs]);
    }
  }

  return best;
}

function heuristicRank(state, data) {
  const stats = teamHpStats(state, data);
  if (state.phase === "victory") return 10_000_000 + scoreState(state, data);
  if (state.phase === "game-over") return -10_000_000 + scoreState(state, data);

  // Team synergy trait bonus (rewards matching attributes)
  const speciesList = state.team
    .map((u) => data.species.get(u.speciesId))
    .filter(Boolean);
  const traits = computeTeamTraits(speciesList.map((s) => s.attribute));
  let traitBonus = 0;
  for (const t of traits) {
    traitBonus += t.bonusPercent * 6;
  }

  const equippedCount = state.team.filter((u) => u.itemId !== null).length;
  const itemBonus = equippedCount * 120 + state.inventory.length * 70;

  return (
    (state.mapIndex - 1) * 8000 +
    state.battlesWon * 2800 +
    stats.teamSize * 900 +
    stats.alive * 700 +
    stats.sumLevels * 95 +
    Math.round(stats.hpRatio * 2200) +
    traitBonus +
    itemBonus
  );
}

/**
 * Deterministic DAG Beam Search TAS Solver optimizing:
 *  - map path selection
 *  - recruitment / rare / trade / item selection
 *  - item equipping
 *  - pre-combat team reordering with exact deterministic battle lookahead
 *  - digivolution accept vs defer
 */
export function solveTasBeam(seed, data, starterSpeciesId, beamWidth = 28) {
  const initState = startRun(data, starterSpeciesId, seed, "normal");
  let beam = [{ state: initState, actions: [], score: heuristicRank(initState, data) }];
  let bestTerminal = null;
  let guard = 0;

  const considerTerminal = (node) => {
    const s = scoreState(node.state, data);
    if (!bestTerminal || s > bestTerminal.finalScore) {
      bestTerminal = {
        actions: node.actions,
        finalScore: s,
        phase: node.state.phase,
        state: node.state,
      };
    }
  };

  while (beam.length > 0 && guard++ < 500) {
    const nextBeam = [];

    for (const node of beam) {
      const { state, actions } = node;
      if (state.phase === "victory" || state.phase === "game-over") {
        considerTerminal(node);
        continue;
      }

      if (state.phase === "map") {
        const current = state.map.nodes.find((n) => n.id === state.currentNodeId);
        const accessible = (current?.next ?? [])
          .map((id) => state.map.nodes.find((n) => n.id === id))
          .filter(Boolean);

        for (const target of accessible) {
          const isCombat = target.type === "battle" || target.type === "rival" || target.type === "boss";
          if (isCombat) {
            const opt = optimizeBeforeCombat(state, data, target.id);
            const nextState = opt.state;
            const nextActs = [...actions, ...opt.acts];
            nextBeam.push({ state: nextState, actions: nextActs, score: heuristicRank(nextState, data) });
          } else {
            const act = `N:${target.id}`;
            const nextState = applyAction(state, data, act);
            nextBeam.push({ state: nextState, actions: [...actions, act], score: heuristicRank(nextState, data) });
          }
        }
      } else if (state.phase === "encounter") {
        const enc = state.encounter;
        if (enc.kind === "recruit") {
          if (state.team.length < MAX_TEAM_SIZE) {
            for (let i = 0; i < enc.options.length; i++) {
              const act = `R:${i}`;
              const ns = applyAction(state, data, act);
              nextBeam.push({ state: ns, actions: [...actions, act], score: heuristicRank(ns, data) });
            }
          } else {
            const act = "R:skip";
            const ns = applyAction(state, data, act);
            nextBeam.push({ state: ns, actions: [...actions, act], score: heuristicRank(ns, data) });
          }
        } else if (enc.kind === "rare") {
          if (state.team.length < MAX_TEAM_SIZE) {
            for (const accept of ["1", "0"]) {
              const act = `A:${accept}`;
              const ns = applyAction(state, data, act);
              nextBeam.push({ state: ns, actions: [...actions, act], score: heuristicRank(ns, data) });
            }
          } else {
            const act = "A:0";
            const ns = applyAction(state, data, act);
            nextBeam.push({ state: ns, actions: [...actions, act], score: heuristicRank(ns, data) });
          }
        } else if (enc.kind === "trade") {
          const skipAct = "T:skip";
          const nsSkip = applyAction(state, data, skipAct);
          nextBeam.push({ state: nsSkip, actions: [...actions, skipAct], score: heuristicRank(nsSkip, data) });

          // Consider trading out the 2 lowest-level units or any fainted unit
          const sorted = [...state.team].sort((a, b) => a.level - b.level || a.currentHp - b.currentHp);
          const tradeTargets = sorted.slice(0, Math.min(2, sorted.length));
          for (const u of tradeTargets) {
            const act = `T:${u.uid}`;
            const ns = applyAction(state, data, act);
            nextBeam.push({ state: ns, actions: [...actions, act], score: heuristicRank(ns, data) });
          }
        } else if (enc.kind === "item") {
          for (let i = 0; i < enc.options.length; i++) {
            const act = `I:${i}`;
            const ns = applyAction(state, data, act);
            nextBeam.push({ state: ns, actions: [...actions, act], score: heuristicRank(ns, data) });
          }
        } else {
          const act = "D";
          const ns = applyAction(state, data, act);
          nextBeam.push({ state: ns, actions: [...actions, act], score: heuristicRank(ns, data) });
        }
      } else if (state.phase === "digivolve") {
        const prompt = state.digivolveQueue[0];
        for (const optId of prompt.options) {
          const act = `E:${optId}`;
          const ns = applyAction(state, data, act);
          nextBeam.push({ state: ns, actions: [...actions, act], score: heuristicRank(ns, data) });
        }
        // Also evaluate deferring evolution (keeps stale-stage bonus, skips heal)
        const skipAct = "E:skip";
        const nsSkip = applyAction(state, data, skipAct);
        nextBeam.push({ state: nsSkip, actions: [...actions, skipAct], score: heuristicRank(nsSkip, data) });
      }
    }

    // Separate terminal states from active states
    const active = [];
    for (const cand of nextBeam) {
      if (cand.state.phase === "victory" || cand.state.phase === "game-over") {
        considerTerminal(cand);
      } else {
        active.push(cand);
      }
    }

    // Deduplicate active states by compact signature keeping highest score
    const dedup = new Map();
    for (const cand of active) {
      const s = cand.state;
      const teamSig = s.team.map((u) => `${u.speciesId}@${u.level}:${u.currentHp}:${u.itemId ?? "-"}`).join(",");
      const key = `${s.mapIndex}|${s.currentNodeId}|${s.phase}|${s.battlesWon}|${s.inventory.join(",")}|${teamSig}`;
      const prev = dedup.get(key);
      if (!prev || cand.score > prev.score) dedup.set(key, cand);
    }

    const sortedActive = [...dedup.values()].sort((a, b) => b.score - a.score);
    beam = sortedActive.slice(0, beamWidth);

    // Early exit once we already have a victory and no active state is strictly on track to beat it
    if (bestTerminal?.phase === "victory" && beam.length > 0 && guard > 450) {
      break;
    }
  }

  if (!bestTerminal) {
    throw new Error(`Beam search did not terminate for seed ${seed}`);
  }
  return bestTerminal.actions;
}
