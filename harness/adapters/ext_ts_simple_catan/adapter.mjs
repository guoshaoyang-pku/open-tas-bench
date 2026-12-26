import "./ts_loader.mjs";
import crypto from "node:crypto";

const { createInitialState } = await import("./upstream/src/model/setup.ts");
const { applyAction } = await import("./upstream/src/model/game-logic.ts");
const { getValidActions, getSettlementPossibilities } = await import("./upstream/src/model/validation.ts");
const { getNodesForTile, parseEdgeId } = await import("./upstream/src/model/board.ts");
const { RESOURCE_INDEX, TERRAIN_TO_RESOURCE, CITY_COST, SETTLEMENT_COST, ROAD_COST } = await import("./upstream/src/model/decks.ts");
const { ALL_RESOURCES } = await import("./upstream/src/model/types.ts");

export const UPSTREAM_REPO = "https://github.com/Erodenn/Simple-Catan";
export const UPSTREAM_COMMIT = "c0ba90a00df2b36f302d329c2c8ea0d5ef9136d6";
export const UPSTREAM_LICENSE = "MIT";
export const GAME_ID = "ext_ts_simple_catan";
export const METRIC_LABEL =
  "Catan outcome score (+1000 win bonus, -1000 loss penalty, 0 draw, plus VP margin*50, speed bonus on win, and pip production margin; higher is better)";

const PIP_WEIGHTS = {
  2: 1,
  3: 2,
  4: 3,
  5: 4,
  6: 5,
  7: 0,
  8: 5,
  9: 4,
  10: 3,
  11: 2,
  12: 1,
};

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function actionKey(action) {
  switch (action.type) {
    case "buildSettlement":
      return `S:${action.nodeId}`;
    case "buildRoad":
      return `R:${action.edge}`;
    case "buildCity":
      return `C:${action.nodeId}`;
    case "maritimeTrade":
      return `T:${action.give}>${action.receive}@${action.ratio}`;
    case "rollDice":
      return "ROLL";
    case "endTurn":
      return "END";
  }
}

function buildNodeInfoCache(board) {
  const nodeInfo = new Map();
  for (const nodeId of board.graph.allNodes()) {
    nodeInfo.set(nodeId, {
      pips: 0,
      resPips: [0, 0, 0, 0, 0],
      resMask: 0,
      distinctRes: 0,
      port: board.portNodes[String(nodeId)] || null,
    });
  }
  for (const tile of board.tiles) {
    const res = TERRAIN_TO_RESOURCE[tile.terrain];
    if (!res || tile.number == null) continue;
    const w = PIP_WEIGHTS[tile.number] || 0;
    const rIdx = RESOURCE_INDEX[res];
    for (const nid of getNodesForTile(tile)) {
      const info = nodeInfo.get(nid);
      if (!info) continue;
      info.pips += w;
      info.resPips[rIdx] += w;
      if ((info.resMask & (1 << rIdx)) === 0) {
        info.resMask |= 1 << rIdx;
        info.distinctRes += 1;
      }
    }
  }
  return nodeInfo;
}

function computeProductionVector(state, color, nodeInfo) {
  const vec = [0, 0, 0, 0, 0];
  let totalPips = 0;
  let mask = 0;
  for (const [nidStr, b] of Object.entries(state.board.buildings)) {
    if (b.owner !== color) continue;
    const mult = b.type === "city" ? 2 : 1;
    const info = nodeInfo.get(Number(nidStr));
    if (!info) continue;
    totalPips += info.pips * mult;
    mask |= info.resMask;
    for (let i = 0; i < 5; i++) vec[i] += info.resPips[i] * mult;
  }
  let distinct = 0;
  for (let i = 0; i < 5; i++) if (mask & (1 << i)) distinct += 1;
  return { vec, totalPips, distinct };
}

function hasPortBonus(state, color, nodeInfo) {
  let score = 0;
  const prod = computeProductionVector(state, color, nodeInfo);
  for (const [nidStr, b] of Object.entries(state.board.buildings)) {
    if (b.owner !== color) continue;
    const port = state.board.portNodes[nidStr];
    if (!port) continue;
    if (port.resource === null) {
      score += 4.5;
    } else {
      const rIdx = RESOURCE_INDEX[port.resource];
      score += 2.5 + prod.vec[rIdx] * 0.65;
    }
  }
  return score;
}

function costProximity(resources, cost) {
  let missing = 0;
  let matched = 0;
  for (let i = 0; i < 5; i++) {
    const need = cost[i];
    if (need === 0) continue;
    const have = resources[i];
    if (have >= need) matched += need;
    else {
      matched += have;
      missing += need - have;
    }
  }
  return { matched, missing };
}

function expansionPotential(state, color, nodeInfo) {
  const { board } = state;
  const graph = board.graph;
  const candidateNodes = new Set();

  for (const [edgeId, owner] of Object.entries(board.roads)) {
    if (owner !== color) continue;
    const [a, b] = parseEdgeId(edgeId);
    candidateNodes.add(a);
    candidateNodes.add(b);
  }
  for (const [nidStr, b] of Object.entries(board.buildings)) {
    if (b.owner !== color) continue;
    const nid = Number(nidStr);
    for (const nb of graph.neighbors(nid)) {
      for (const nb2 of graph.neighbors(nb)) {
        candidateNodes.add(nb2);
      }
    }
  }

  let bestOpen = 0;
  let connectedOpen = 0;
  for (const nid of candidateNodes) {
    if (board.buildings[String(nid)] !== undefined) continue;
    let tooClose = false;
    for (const nb of graph.neighbors(nid)) {
      if (board.buildings[String(nb)] !== undefined) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    const info = nodeInfo.get(nid);
    if (!info) continue;
    let onOwnRoad = false;
    for (const eid of graph.edgesOf(nid)) {
      if (board.roads[eid] === color) {
        onOwnRoad = true;
        break;
      }
    }
    if (onOwnRoad) {
      connectedOpen += info.pips;
    } else if (info.pips > bestOpen) {
      bestOpen = info.pips;
    }
  }
  return connectedOpen * 1.15 + bestOpen * 0.25;
}

function evaluateBoardForColor(state, color, nodeInfo) {
  const player = state.players.find((p) => p.color === color);
  if (!player) return -1e9;
  if (state.phase.type === "gameOver") {
    return state.phase.winner === color ? 100000 : -100000;
  }

  const maxOppVp = Math.max(
    ...state.players.filter((p) => p.color !== color).map((p) => p.victoryPoints)
  );
  const maxOppRoad = Math.max(
    ...state.players.filter((p) => p.color !== color).map((p) => p.longestRoadLength)
  );

  const prod = computeProductionVector(state, color, nodeInfo);
  const portScore = hasPortBonus(state, color, nodeInfo);
  const expand = expansionPotential(state, color, nodeInfo);

  // Value VP, production, resource balance, ports, expansion, and longest road race
  let score = 0;
  score += player.victoryPoints * 120;
  score += (player.victoryPoints - maxOppVp) * 28;
  score += prod.totalPips * 4.2;
  score += prod.distinct * 9.0;

  // Balance bonus: reward having non-zero production of key build combos
  const wheat = prod.vec[RESOURCE_INDEX.wheat];
  const ore = prod.vec[RESOURCE_INDEX.ore];
  const wood = prod.vec[RESOURCE_INDEX.wood];
  const brick = prod.vec[RESOURCE_INDEX.brick];
  const sheep = prod.vec[RESOURCE_INDEX.sheep];
  score += Math.min(wood, brick) * 1.8;
  score += Math.min(wheat, ore) * 2.2;
  if (sheep > 0 && wheat > 0 && wood > 0 && brick > 0) score += 8;
  if (wheat > 0 && ore > 0) score += 6;

  // Longest road contest
  if (state.longestRoadHolder === color) score += 35;
  if (player.longestRoadLength >= 4 && player.longestRoadLength >= maxOppRoad) {
    score += 12 + player.longestRoadLength * 1.8;
  } else {
    score += Math.min(player.longestRoadLength, 6) * 2.4;
  }

  score += portScore;
  score += expand * 0.7;

  // Current hand value (prefer efficient build readiness, mildly penalize hoarding >= 8)
  const totalCards = player.resources.reduce((a, b) => a + b, 0);
  const cityProx = costProximity(player.resources, CITY_COST);
  const settProx = costProximity(player.resources, SETTLEMENT_COST);
  const roadProx = costProximity(player.resources, ROAD_COST);
  score += cityProx.matched * 2.6 + (cityProx.missing === 0 && player.settlementsBuilt > 0 ? 10 : 0);
  score += settProx.matched * 2.2 + (settProx.missing === 0 ? 8 : 0);
  score += roadProx.matched * 1.0;
  if (totalCards > 7) score -= (totalCards - 7) * 1.5;

  // Mild bonus for having built cities (higher production ceiling, keeps settlements free)
  score += player.citiesBuilt * 18;
  score += player.settlementsBuilt * 10;

  return score;
}

function chooseRoadTowardBestNode(state, actions, color, nodeInfo) {
  let bestAction = actions[0];
  let bestVal = -Infinity;
  const { board } = state;
  const graph = board.graph;

  for (const act of actions) {
    const [a, b] = parseEdgeId(act.edge);
    let val = 0;
    for (const endNode of [a, b]) {
      const building = board.buildings[String(endNode)];
      if (building && building.owner === color) continue;
      // Score neighbor nodes reachable from this edge (2 steps away for distance rule)
      for (const nb of graph.neighbors(endNode)) {
        if (board.buildings[String(nb)] !== undefined) continue;
        let tooClose = false;
        for (const nb2 of graph.neighbors(nb)) {
          if (board.buildings[String(nb2)] !== undefined) {
            tooClose = true;
            break;
          }
        }
        if (!tooClose) {
          const info = nodeInfo.get(nb);
          if (info) val = Math.max(val, info.pips + info.distinctRes * 1.5);
        }
      }
      const endInfo = nodeInfo.get(endNode);
      if (endInfo && endInfo.port) val += 1.5;
    }
    const keyTie = actionKey(act);
    if (
      val > bestVal + 1e-9 ||
      (Math.abs(val - bestVal) <= 1e-9 && keyTie < actionKey(bestAction))
    ) {
      bestVal = val;
      bestAction = act;
    }
  }
  return bestAction;
}

// Weak baseline: pure greedy highest-pip setup, first legal road, immediate builds only, no trading.
function selectBaselineAction(state, actions, nodeInfo, turnActionsUsed) {
  const { phase } = state;
  const player = state.players[state.currentPlayerIndex];

  if (phase.type === "setup") {
    if (phase.placing === "settlement") {
      let best = actions[0];
      let bestPips = -Infinity;
      for (const a of actions) {
        const pips = nodeInfo.get(a.nodeId)?.pips ?? 0;
        if (pips > bestPips || (pips === bestPips && a.nodeId < best.nodeId)) {
          bestPips = pips;
          best = a;
        }
      }
      return best;
    }
    // First legal road lexicographically
    return [...actions].sort((a, b) => actionKey(a).localeCompare(actionKey(b)))[0];
  }

  if (phase.type === "roll") return actions[0];

  if (turnActionsUsed >= 6) return { type: "endTurn" };

  // Priority: settlement > city > road (up to 6 roads) > endTurn. No maritime trades!
  const settlements = actions.filter((a) => a.type === "buildSettlement");
  if (settlements.length > 0) {
    return settlements.sort((a, b) => a.nodeId - b.nodeId)[0];
  }
  const cities = actions.filter((a) => a.type === "buildCity");
  if (cities.length > 0) {
    return cities.sort((a, b) => a.nodeId - b.nodeId)[0];
  }
  const roads = actions.filter((a) => a.type === "buildRoad");
  if (roads.length > 0 && player.roadsBuilt < 8) {
    return roads.sort((a, b) => actionKey(a).localeCompare(actionKey(b)))[0];
  }
  return { type: "endTurn" };
}

// Fixed deterministic balanced opponent used for all benchmarks.
function selectOpponentAction(state, actions, nodeInfo, turnActionsUsed) {
  const { phase } = state;
  const player = state.players[state.currentPlayerIndex];
  const color = player.color;

  if (phase.type === "setup") {
    if (phase.placing === "settlement") {
      const prod = computeProductionVector(state, color, nodeInfo);
      let existingMask = 0;
      for (let i = 0; i < 5; i++) if (prod.vec[i] > 0) existingMask |= 1 << i;
      let best = actions[0];
      let bestScore = -Infinity;
      for (const a of actions) {
        const info = nodeInfo.get(a.nodeId);
        let sc = info.pips * 2.0 + info.distinctRes * 2.5;
        let newCount = 0;
        for (let i = 0; i < 5; i++) {
          if ((info.resMask & (1 << i)) && !(existingMask & (1 << i))) newCount++;
        }
        sc += newCount * 3.0;
        if (info.port) sc += info.port.resource === null ? 2.0 : 1.5;
        if (sc > bestScore + 1e-9 || (Math.abs(sc - bestScore) <= 1e-9 && a.nodeId < best.nodeId)) {
          bestScore = sc;
          best = a;
        }
      }
      return best;
    }
    return chooseRoadTowardBestNode(state, actions, color, nodeInfo);
  }

  if (phase.type === "roll") return actions[0];
  if (turnActionsUsed >= 8) return { type: "endTurn" };

  // Build city > settlement > road (to open node or longest road)
  const cities = actions.filter((a) => a.type === "buildCity");
  if (cities.length > 0) {
    let best = cities[0];
    let bestPips = -1;
    for (const c of cities) {
      const pips = nodeInfo.get(c.nodeId)?.pips ?? 0;
      if (pips > bestPips || (pips === bestPips && c.nodeId < best.nodeId)) {
        bestPips = pips;
        best = c;
      }
    }
    return best;
  }

  const settlements = actions.filter((a) => a.type === "buildSettlement");
  if (settlements.length > 0) {
    let best = settlements[0];
    let bestPips = -1;
    for (const s of settlements) {
      const info = nodeInfo.get(s.nodeId);
      const sc = info.pips + info.distinctRes * 1.2;
      if (sc > bestPips || (Math.abs(sc - bestPips) <= 1e-9 && s.nodeId < best.nodeId)) {
        bestPips = sc;
        best = s;
      }
    }
    return best;
  }

  // Smart maritime trade: if a single trade lets us immediately build city/settlement, take it
  const trades = actions.filter((a) => a.type === "maritimeTrade");
  if (trades.length > 0 && turnActionsUsed < 5) {
    for (const t of trades) {
      const next = applyAction(state, t);
      const nextActs = getValidActions(next);
      if (nextActs.some((x) => x.type === "buildCity" || x.type === "buildSettlement")) {
        return t;
      }
    }
  }

  const roads = actions.filter((a) => a.type === "buildRoad");
  const canSettleLater = getSettlementPossibilities(state, color, false).length > 0;
  if (roads.length > 0 && player.roadsBuilt < 10 && (!canSettleLater || player.roadsBuilt < 5)) {
    return chooseRoadTowardBestNode(state, roads, color, nodeInfo);
  }

  // Dump surplus resource >= 5 via maritime trade toward rarest needed resource
  if (trades.length > 0 && turnActionsUsed < 4) {
    const needOrder = ["wheat", "ore", "wood", "brick", "sheep"];
    let bestTrade = null;
    let bestVal = -Infinity;
    for (const t of trades) {
      const giveAmt = player.resources[RESOURCE_INDEX[t.give]];
      if (giveAmt < t.ratio + 1 && giveAmt < 5) continue;
      const recvAmt = player.resources[RESOURCE_INDEX[t.receive]];
      const val = (giveAmt - t.ratio) * 2 - recvAmt * 2 - needOrder.indexOf(t.receive) * 0.2;
      if (val > bestVal) {
        bestVal = val;
        bestTrade = t;
      }
    }
    if (bestTrade) return bestTrade;
  }

  return { type: "endTurn" };
}

// Roll forward setup draft deterministically to evaluate a setup placement
function simulateSetupRollout(state, agentColor, nodeInfo, stats) {
  let s = state;
  let steps = 0;
  while (s.phase.type === "setup" && steps < 16) {
    const acts = getValidActions(s);
    if (acts.length === 0) break;
    const act = selectOpponentAction(s, acts, nodeInfo, 0);
    s = applyAction(s, act);
    stats.nodes += 1;
    steps += 1;
  }
  if (steps > stats.maxDepth) stats.maxDepth = steps;
  return evaluateBoardForColor(s, agentColor, nodeInfo);
}

// TAS agent: multi-ply deterministic expected-value beam search over setup draft + main turn action sequences.
function selectTasAction(state, actions, nodeInfo, stats, turnQueue) {
  const { phase } = state;
  const player = state.players[state.currentPlayerIndex];
  const color = player.color;

  if (phase.type === "roll") {
    return actions[0];
  }

  if (phase.type === "setup") {
    if (phase.placing === "settlement") {
      // Score all legal settlement nodes quickly, then run full setup rollout on top-8
      const scored = actions
        .map((a) => {
          const next = applyAction(state, a);
          stats.nodes += 1;
          const ev = evaluateBoardForColor(next, color, nodeInfo);
          return { action: a, quickEv: ev };
        })
        .sort((x, y) => y.quickEv - x.quickEv || x.action.nodeId - y.action.nodeId);

      const top = scored.slice(0, 8);
      let best = top[0].action;
      let bestEv = -Infinity;
      for (const cand of top) {
        const next = applyAction(state, cand.action);
        stats.nodes += 1;
        const ev = simulateSetupRollout(next, color, nodeInfo, stats);
        if (ev > bestEv + 1e-9 || (Math.abs(ev - bestEv) <= 1e-9 && cand.action.nodeId < best.nodeId)) {
          bestEv = ev;
          best = cand.action;
        }
      }
      return best;
    }
    // Setup road: evaluate each legal road with full setup rollout
    let best = actions[0];
    let bestEv = -Infinity;
    for (const a of actions) {
      const next = applyAction(state, a);
      stats.nodes += 1;
      const ev = simulateSetupRollout(next, color, nodeInfo, stats);
      if (
        ev > bestEv + 1e-9 ||
        (Math.abs(ev - bestEv) <= 1e-9 && actionKey(a) < actionKey(best))
      ) {
        bestEv = ev;
        best = a;
      }
    }
    return best;
  }

  // Main phase: execute precomputed optimal turn plan if already queued
  if (turnQueue.length > 0) {
    return turnQueue.shift();
  }

  // Beam search over multi-action turn sequences (including trade->build combos & longest-road swings)
  const MAX_DEPTH = 4;
  const BEAM_WIDTH = 10;

  let bestPlan = [{ type: "endTurn" }];
  let bestScore = evaluateBoardForColor(state, color, nodeInfo);

  // Also check winning immediately via endTurn if already >= 10 VP
  if (player.victoryPoints >= 10) {
    return { type: "endTurn" };
  }

  let frontier = [{ state, plan: [], tradedPairs: new Set() }];

  for (let depth = 1; depth <= MAX_DEPTH; depth++) {
    const nextFrontier = [];
    for (const node of frontier) {
      const acts = getValidActions(node.state);
      for (const act of acts) {
        if (act.type === "endTurn") {
          const endSt = applyAction(node.state, act);
          stats.nodes += 1;
          const ev = evaluateBoardForColor(endSt, color, nodeInfo);
          if (ev > bestScore + 1e-9) {
            bestScore = ev;
            bestPlan = [...node.plan, act];
          }
          continue;
        }
        // Prevent cyclic maritime trades (A->B then B->A)
        let tradedPairs = node.tradedPairs;
        if (act.type === "maritimeTrade") {
          const revKey = `${act.receive}>${act.give}`;
          if (node.tradedPairs.has(revKey)) continue;
          if (node.plan.filter((p) => p.type === "maritimeTrade").length >= 2) continue;
          tradedPairs = new Set(node.tradedPairs);
          tradedPairs.add(`${act.give}>${act.receive}`);
        }
        const nxt = applyAction(node.state, act);
        stats.nodes += 1;
        const ev = evaluateBoardForColor(nxt, color, nodeInfo);
        const newPlan = [...node.plan, act];

        if (depth > stats.maxDepth) stats.maxDepth = depth;

        // Check immediate win at end of this sequence
        if (nxt.players.find((p) => p.color === color).victoryPoints >= 10) {
          const winPlan = [...newPlan, { type: "endTurn" }];
          bestPlan = winPlan;
          bestScore = 100000;
          turnQueue.push(...bestPlan.slice(1));
          return bestPlan[0];
        }

        if (ev > bestScore + 1e-9) {
          bestScore = ev;
          bestPlan = [...newPlan, { type: "endTurn" }];
        }

        nextFrontier.push({ state: nxt, plan: newPlan, tradedPairs, ev });
      }
    }

    if (nextFrontier.length === 0) break;
    nextFrontier.sort((a, b) => {
      if (Math.abs(b.ev - a.ev) > 1e-9) return b.ev - a.ev;
      return actionKey(a.plan[0]).localeCompare(actionKey(b.plan[0]));
    });

    // Deduplicate by player state signature
    const seen = new Set();
    frontier = [];
    for (const item of nextFrontier) {
      const p = item.state.players.find((pl) => pl.color === color);
      const sig = `${p.victoryPoints}|${p.resources.join(",")}|${p.roadsBuilt}|${p.settlementsBuilt}|${p.citiesBuilt}|${item.state.longestRoadHolder}`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      frontier.push(item);
      if (frontier.length >= BEAM_WIDTH) break;
    }
  }

  turnQueue.push(...bestPlan.slice(1));
  return bestPlan[0];
}

function summarizeState(state, nodeInfo) {
  return {
    turn: state.turnNumber,
    phase: state.phase,
    longestRoadHolder: state.longestRoadHolder,
    players: state.players.map((p) => ({
      color: p.color,
      vp: p.victoryPoints,
      roads: p.roadsBuilt,
      settlements: p.settlementsBuilt,
      cities: p.citiesBuilt,
      longestRoad: p.longestRoadLength,
      resources: p.resources,
      pips: computeProductionVector(state, p.color, nodeInfo).totalPips,
    })),
    buildingsCount: Object.keys(state.board.buildings).length,
    roadsCount: Object.keys(state.board.roads).length,
  };
}

export function runMatch(scenario, agentId) {
  const t0 = performance.now();
  let state = createInitialState(scenario.player_count, scenario.board_seed);
  const nodeInfo = buildNodeInfoCache(state.board);
  const agentColor = state.players[scenario.agent_seat].color;

  const actions = [];
  const stats = { nodes: 0, maxDepth: 0 };
  let turnActionsUsed = 0;
  let lastTurnKey = -1;
  let agentMoves = 0;
  const turnQueue = [];

  while (state.phase.type !== "gameOver" && state.turnNumber < scenario.max_turns) {
    const valid = getValidActions(state);
    if (valid.length === 0) break;

    const currentSeat = state.currentPlayerIndex;
    const isAgent = currentSeat === scenario.agent_seat;
    const turnKey = state.turnNumber * 10 + currentSeat;
    if (turnKey !== lastTurnKey) {
      turnActionsUsed = 0;
      lastTurnKey = turnKey;
      turnQueue.length = 0;
    }

    let action;
    if (isAgent) {
      if (agentId === "baseline_greedy_v1") {
        action = selectBaselineAction(state, valid, nodeInfo, turnActionsUsed);
      } else if (agentId === "tas_ev_lookahead_v1") {
        action = selectTasAction(state, valid, nodeInfo, stats, turnQueue);
      } else {
        throw new Error(`Unknown agentId: ${agentId}`);
      }
      if (action.type !== "rollDice" && action.type !== "endTurn") {
        agentMoves += 1;
      }
    } else {
      action = selectOpponentAction(state, valid, nodeInfo, turnActionsUsed);
    }

    const color = state.players[currentSeat].color;
    actions.push(`${color[0].toUpperCase()}:${actionKey(action)}`);
    state = applyAction(state, action);
    turnActionsUsed += 1;
  }

  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(6));
  const summary = summarizeState(state, nodeInfo);
  const agentPlayer = state.players[scenario.agent_seat];
  const oppPlayers = state.players.filter((_, i) => i !== scenario.agent_seat);
  const bestOppVp = Math.max(...oppPlayers.map((p) => p.victoryPoints));
  const agentProd = computeProductionVector(state, agentColor, nodeInfo).totalPips;
  const bestOppProd = Math.max(
    ...oppPlayers.map((p) => computeProductionVector(state, p.color, nodeInfo).totalPips)
  );

  let outcome = "draw";
  let winner = null;
  let solved = false;
  if (state.phase.type === "gameOver") {
    winner = state.phase.winner;
    if (winner === agentColor) {
      outcome = "win";
      solved = true;
    } else {
      outcome = "loss";
      solved = false;
    }
  }

  const vpMargin = agentPlayer.victoryPoints - bestOppVp;
  const prodMargin = agentProd - bestOppProd;
  const speedBonus = solved ? Math.max(0, scenario.max_turns - state.turnNumber) : 0;
  const outcomeBonus = outcome === "win" ? 1000 : outcome === "loss" ? -1000 : 0;
  const finalScore = outcomeBonus + vpMargin * 50 + speedBonus + prodMargin;

  const actionsStr = actions.join("\n");
  const stateStr = JSON.stringify(summary);
  const actionsSha = sha256Hex(actionsStr);
  const stateSha = sha256Hex(stateStr);
  const determinismHash = sha256Hex(`${UPSTREAM_COMMIT}|${scenario.level_id}|${agentId}|${scenario.rng_seed}|${actionsSha}|${stateSha}|${finalScore}`);

  return {
    actions,
    final_score: finalScore,
    frames_or_moves: agentMoves,
    solved,
    outcome,
    winner,
    agent_color: agentColor,
    agent_vp: agentPlayer.victoryPoints,
    best_opp_vp: bestOppVp,
    vp_margin: vpMargin,
    agent_pips: agentProd,
    best_opp_pips: bestOppProd,
    prod_margin: prodMargin,
    agent_roads: agentPlayer.roadsBuilt,
    agent_settlements: agentPlayer.settlementsBuilt,
    agent_cities: agentPlayer.citiesBuilt,
    agent_longest_road: agentPlayer.longestRoadLength,
    longest_road_holder: state.longestRoadHolder,
    total_turns: state.turnNumber,
    total_actions: actions.length,
    search_nodes: stats.nodes,
    max_depth_seen: stats.maxDepth,
    final_state_summary: summary,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
    determinism_hash: determinismHash,
    elapsed_sec: elapsedSec,
  };
}
