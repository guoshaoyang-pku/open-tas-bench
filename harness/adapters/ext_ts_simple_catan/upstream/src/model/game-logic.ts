import type {
  Building,
  FreqDeck,
  GameState,
  NodeId,
  PlayerColor,
  PlayerState,
  Resource,
} from './types';
import type { GameAction } from './actions';
import {
  emptyDeck,
  freqdeckAdd,
  freqdeckSubtract,
  ROAD_COST,
  SETTLEMENT_COST,
  CITY_COST,
  RESOURCE_INDEX,
  TERRAIN_TO_RESOURCE,
} from './decks';
import { getNodesForTile } from './board';
import { calculateLongestRoad } from './longest-road';
import { createRng } from '../utils/random';

function cloneState(state: GameState): GameState {
  const newState = structuredClone(state);
  newState.board.graph = state.board.graph;
  return newState;
}

function getPlayer(state: GameState): PlayerState {
  return state.players[state.currentPlayerIndex]!;
}

function updateLongestRoad(state: GameState): void {
  const { board } = state;

  for (const player of state.players) {
    player.longestRoadLength = calculateLongestRoad(
      board.roads,
      board.buildings,
      board.graph,
      player.color,
    );
  }

  // Determine longest road holder (minimum 5 to qualify)
  let maxLen = 4; // threshold: must exceed 4 (i.e., >=5)
  let holder: PlayerColor | null = null;

  for (const player of state.players) {
    if (player.longestRoadLength > maxLen) {
      maxLen = player.longestRoadLength;
      holder = player.color;
    } else if (player.longestRoadLength === maxLen && holder !== null) {
      // Tie: current holder retains if they match, otherwise no change
      if (state.longestRoadHolder === player.color) {
        holder = player.color;
      }
    }
  }

  // If nobody qualifies (all < 5), holder is null
  if (maxLen < 5) holder = null;

  // If current holder lost their lead, VP adjustments needed
  const oldHolder = state.longestRoadHolder;
  if (oldHolder !== holder) {
    if (oldHolder !== null) {
      const oldPlayer = state.players.find((p) => p.color === oldHolder);
      if (oldPlayer) oldPlayer.victoryPoints -= 2;
    }
    if (holder !== null) {
      const newPlayer = state.players.find((p) => p.color === holder);
      if (newPlayer) newPlayer.victoryPoints += 2;
    }
    state.longestRoadHolder = holder;
  }
}

/** Mutably add `amount` at `idx` in a FreqDeck (typed helper for noUncheckedIndexedAccess). */
function deckMutAdd(deck: FreqDeck, idx: number, amount: number): void {
  (deck as number[])[idx] = ((deck as number[])[idx] ?? 0) + amount;
}

/** Read a FreqDeck at variable index (typed helper for noUncheckedIndexedAccess). */
function deckAt(deck: FreqDeck, idx: number): number {
  return (deck as number[])[idx] ?? 0;
}

function yieldResources(state: GameState, diceTotal: number): void {
  const { board } = state;

  // Accumulate resource needs per player index
  const needs: FreqDeck[] = state.players.map(() => emptyDeck());

  for (const tile of board.tiles) {
    if (tile.number !== diceTotal) continue;
    const resource = TERRAIN_TO_RESOURCE[tile.terrain];
    if (resource === null) continue;

    const resIdx = RESOURCE_INDEX[resource];
    const tileNodes = getNodesForTile(tile);

    for (const nodeId of tileNodes) {
      const building: Building | undefined = board.buildings[String(nodeId)];
      if (!building) continue;

      const playerIdx = state.players.findIndex(
        (p) => p.color === building.owner,
      );
      if (playerIdx === -1) continue;

      const need = needs[playerIdx];
      if (!need) continue;
      const amount = building.type === 'city' ? 2 : 1;
      deckMutAdd(need, resIdx, amount);
    }
  }

  // For each resource: check if bank can cover all needs
  for (let resIdx = 0; resIdx < 5; resIdx++) {
    let totalNeeded = 0;
    for (const need of needs) {
      totalNeeded += deckAt(need, resIdx);
    }
    if (totalNeeded === 0) continue;
    if (deckAt(state.bank, resIdx) < totalNeeded) continue; // skip this resource entirely

    // Distribute
    for (let pi = 0; pi < state.players.length; pi++) {
      const playerNeed = needs[pi];
      const player = state.players[pi];
      if (!playerNeed || !player) continue;
      const amount = deckAt(playerNeed, resIdx);
      if (amount === 0) continue;
      deckMutAdd(player.resources, resIdx, amount);
      deckMutAdd(state.bank, resIdx, -amount);
    }
  }
}

function applyBuildSettlement(
  state: GameState,
  nodeId: NodeId,
): GameState {
  const s = cloneState(state);
  const player = getPlayer(s);
  const isSetup = s.phase.type === 'setup';

  s.board.buildings[String(nodeId)] = { type: 'settlement', owner: player.color };
  player.settlementsBuilt++;
  player.victoryPoints++;

  if (!isSetup) {
    player.resources = freqdeckSubtract(player.resources, SETTLEMENT_COST);
    s.bank = freqdeckAdd(s.bank, SETTLEMENT_COST);
  }

  // Setup round 2: yield starting resources
  if (isSetup && s.phase.type === 'setup' && s.phase.round === 2) {
    for (const tile of s.board.tiles) {
      const tileNodes = getNodesForTile(tile);
      if (!tileNodes.includes(nodeId)) continue;
      const resource = TERRAIN_TO_RESOURCE[tile.terrain];
      if (resource === null) continue;
      const resIdx = RESOURCE_INDEX[resource];
      if (deckAt(s.bank, resIdx) > 0) {
        deckMutAdd(player.resources, resIdx, 1);
        deckMutAdd(s.bank, resIdx, -1);
      }
    }
  }

  if (isSetup && s.phase.type === 'setup') {
    s.phase = { ...s.phase, placing: 'road', settlementNode: nodeId };
  }

  updateLongestRoad(s);
  return s;
}

function applyBuildRoad(state: GameState, edge: string): GameState {
  const s = cloneState(state);
  const player = getPlayer(s);
  const isSetup = s.phase.type === 'setup';

  s.board.roads[edge] = player.color;
  player.roadsBuilt++;

  if (!isSetup) {
    player.resources = freqdeckSubtract(player.resources, ROAD_COST);
    s.bank = freqdeckAdd(s.bank, ROAD_COST);
  }

  updateLongestRoad(s);

  // Setup snake draft advancement
  if (isSetup && s.phase.type === 'setup') {
    const phase = s.phase;
    const playerCount = s.players.length;

    if (phase.round === 1) {
      if (phase.playerIndex < playerCount - 1) {
        // Next player's turn
        const nextIdx = phase.playerIndex + 1;
        s.phase = { type: 'setup', round: 1, playerIndex: nextIdx, placing: 'settlement' };
        s.currentPlayerIndex = nextIdx;
      } else {
        // Last player in round 1 → round 2, same player
        s.phase = { type: 'setup', round: 2, playerIndex: phase.playerIndex, placing: 'settlement' };
      }
    } else {
      // Round 2
      if (phase.playerIndex > 0) {
        // Previous player's turn
        const prevIdx = phase.playerIndex - 1;
        s.phase = { type: 'setup', round: 2, playerIndex: prevIdx, placing: 'settlement' };
        s.currentPlayerIndex = prevIdx;
      } else {
        // Setup complete → roll phase, player 0 starts
        s.phase = { type: 'roll' };
        s.currentPlayerIndex = 0;
      }
    }
  }

  return s;
}

function applyBuildCity(state: GameState, nodeId: NodeId): GameState {
  const s = cloneState(state);
  const player = getPlayer(s);

  s.board.buildings[String(nodeId)] = { type: 'city', owner: player.color };
  player.resources = freqdeckSubtract(player.resources, CITY_COST);
  s.bank = freqdeckAdd(s.bank, CITY_COST);
  player.citiesBuilt++;
  player.settlementsBuilt--;
  player.victoryPoints++;

  return s;
}

function applyRollDice(state: GameState): GameState {
  const s = cloneState(state);
  const rng = createRng(s.turnNumber * 7919 + 42);
  const die1 = rng.nextInt(1, 6);
  const die2 = rng.nextInt(1, 6);
  s.diceRoll = [die1, die2];

  const total = die1 + die2;
  if (total !== 7) {
    yieldResources(s, total);
  }

  s.phase = { type: 'main' };
  return s;
}

function applyEndTurn(state: GameState): GameState {
  const s = cloneState(state);

  s.currentPlayerIndex = (s.currentPlayerIndex + 1) % s.players.length;
  s.turnNumber++;
  s.diceRoll = null;

  // Check win
  for (const player of s.players) {
    if (player.victoryPoints >= 10) {
      s.phase = { type: 'gameOver', winner: player.color };
      return s;
    }
  }

  s.phase = { type: 'roll' };
  return s;
}

function applyMaritimeTrade(
  state: GameState,
  give: Resource,
  receive: Resource,
  ratio: number,
): GameState {
  const s = cloneState(state);
  const player = getPlayer(s);

  const giveIdx = RESOURCE_INDEX[give];
  const receiveIdx = RESOURCE_INDEX[receive];

  deckMutAdd(player.resources, giveIdx, -ratio);
  deckMutAdd(s.bank, giveIdx, ratio);
  deckMutAdd(player.resources, receiveIdx, 1);
  deckMutAdd(s.bank, receiveIdx, -1);

  return s;
}

export function applyAction(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'buildSettlement':
      return applyBuildSettlement(state, action.nodeId);
    case 'buildRoad':
      return applyBuildRoad(state, action.edge);
    case 'buildCity':
      return applyBuildCity(state, action.nodeId);
    case 'rollDice':
      return applyRollDice(state);
    case 'endTurn':
      return applyEndTurn(state);
    case 'maritimeTrade':
      return applyMaritimeTrade(state, action.give, action.receive, action.ratio);
  }
}
