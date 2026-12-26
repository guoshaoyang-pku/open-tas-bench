import type {
  EdgeId,
  FreqDeck,
  GameState,
  NodeId,
  PlayerColor,
  PortType,
  Resource,
} from './types';
import { ALL_RESOURCES } from './types';
import type { GameAction } from './actions';
import {
  freqdeckContains,
  freqdeckGet,
  ROAD_COST,
  SETTLEMENT_COST,
  CITY_COST,
  RESOURCE_INDEX,
} from './decks';
import { parseEdgeId } from './board';

export function canAfford(resources: FreqDeck, cost: FreqDeck): boolean {
  return freqdeckContains(resources, cost);
}

export function getSettlementPossibilities(
  state: GameState,
  color: PlayerColor,
  isSetup: boolean,
): NodeId[] {
  const { board } = state;
  const graph = board.graph;
  const allNodes = graph.allNodes();
  const results: NodeId[] = [];

  for (const nodeId of allNodes) {
    // Must not already have a building
    if (board.buildings[String(nodeId)] !== undefined) continue;

    // Distance rule: no adjacent node has a building
    const neighbors = graph.neighbors(nodeId);
    let tooClose = false;
    for (const neighbor of neighbors) {
      if (board.buildings[String(neighbor)] !== undefined) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    if (!isSetup) {
      // Must connect to own road
      const edges = graph.edgesOf(nodeId);
      let connected = false;
      for (const edgeId of edges) {
        if (board.roads[edgeId] === color) {
          connected = true;
          break;
        }
      }
      if (!connected) continue;

      // Must afford and have supply
      const player = state.players.find((p) => p.color === color);
      if (!player) continue;
      if (!canAfford(player.resources, SETTLEMENT_COST)) continue;
      if (player.settlementsBuilt >= 5) continue;
    }

    results.push(nodeId);
  }

  return results;
}

export function getRoadPossibilities(
  state: GameState,
  color: PlayerColor,
  isSetup: boolean,
  justPlacedSettlement?: NodeId,
): EdgeId[] {
  const { board } = state;
  const graph = board.graph;
  const allEdges = graph.allEdges();
  const results: EdgeId[] = [];

  // Check supply limit
  const player = state.players.find((p) => p.color === color);
  if (!player) return [];
  if (player.roadsBuilt >= 15) return [];

  // In normal play, must afford
  if (!isSetup && !canAfford(player.resources, ROAD_COST)) return [];

  for (const edgeId of allEdges) {
    // Must be unoccupied
    if (board.roads[edgeId] !== undefined) continue;

    const [a, b] = parseEdgeId(edgeId);

    if (isSetup) {
      // In setup, road must connect to a settlement of this player
      // If justPlacedSettlement is given, only allow edges adjacent to it
      if (justPlacedSettlement !== undefined) {
        if (a !== justPlacedSettlement && b !== justPlacedSettlement) continue;
      } else {
        // Allow edges adjacent to any of this player's buildings
        let adjacent = false;
        for (const nodeIdStr of Object.keys(board.buildings)) {
          const building = board.buildings[nodeIdStr];
          if (building !== undefined && building.owner === color) {
            const nodeId = Number(nodeIdStr);
            if (a === nodeId || b === nodeId) {
              adjacent = true;
              break;
            }
          }
        }
        if (!adjacent) continue;
      }
    } else {
      // Must connect to own road or own building
      let connected = false;

      // Check if either endpoint has own building
      const buildingA = board.buildings[String(a)];
      const buildingB = board.buildings[String(b)];
      if (buildingA !== undefined && buildingA.owner === color) connected = true;
      if (buildingB !== undefined && buildingB.owner === color) connected = true;

      // Check if either endpoint connects to own road (through edges of that node)
      if (!connected) {
        for (const node of [a, b]) {
          const nodeEdges = graph.edgesOf(node);
          for (const ne of nodeEdges) {
            if (ne === edgeId) continue;
            if (board.roads[ne] === color) {
              // Check opponent building doesn't block at this node
              const building = board.buildings[String(node)];
              if (building === undefined || building.owner === color) {
                connected = true;
                break;
              }
            }
          }
          if (connected) break;
        }
      }

      if (!connected) continue;
    }

    results.push(edgeId);
  }

  return results;
}

export function getCityPossibilities(
  state: GameState,
  color: PlayerColor,
): NodeId[] {
  const { board } = state;
  const player = state.players.find((p) => p.color === color);
  if (!player) return [];
  if (!canAfford(player.resources, CITY_COST)) return [];
  if (player.citiesBuilt >= 4) return [];

  const results: NodeId[] = [];
  for (const nodeIdStr of Object.keys(board.buildings)) {
    const building = board.buildings[nodeIdStr];
    if (
      building !== undefined &&
      building.owner === color &&
      building.type === 'settlement'
    ) {
      results.push(Number(nodeIdStr));
    }
  }

  return results;
}

export function getMaritimeTradePossibilities(
  state: GameState,
  color: PlayerColor,
): GameAction[] {
  const player = state.players.find((p) => p.color === color);
  if (!player) return [];

  const { board } = state;

  // Determine best ratio for each resource based on ports
  const ratios: Record<Resource, number> = {
    wood: 4,
    brick: 4,
    sheep: 4,
    wheat: 4,
    ore: 4,
  };

  // Check ports accessible to this player (buildings on port nodes)
  for (const nodeIdStr of Object.keys(board.buildings)) {
    const building = board.buildings[nodeIdStr];
    if (building === undefined || building.owner !== color) continue;

    const port: PortType | undefined = board.portNodes[nodeIdStr];
    if (port === undefined) continue;

    if (port.resource === null) {
      // 3:1 generic port — improve all resources to 3 if currently worse
      for (const res of ALL_RESOURCES) {
        if (ratios[res] > 3) ratios[res] = 3;
      }
    } else {
      // 2:1 specific port
      if (ratios[port.resource] > 2) ratios[port.resource] = 2;
    }
  }

  const actions: GameAction[] = [];

  for (const give of ALL_RESOURCES) {
    const ratio = ratios[give];
    if (freqdeckGet(player.resources, give) < ratio) continue;

    for (const receive of ALL_RESOURCES) {
      if (give === receive) continue;
      // Bank must have at least 1 of the requested resource
      if (state.bank[RESOURCE_INDEX[receive]]! < 1) continue;

      actions.push({ type: 'maritimeTrade', give, receive, ratio });
    }
  }

  return actions;
}


export function getValidActions(state: GameState): GameAction[] {
  const { phase } = state;
  const currentPlayer = state.players[state.currentPlayerIndex];
  if (!currentPlayer) return [];
  const color = currentPlayer.color;

  switch (phase.type) {
    case 'setup': {
      if (phase.placing === 'settlement') {
        const nodes = getSettlementPossibilities(state, color, true);
        return nodes.map((nodeId) => ({ type: 'buildSettlement' as const, nodeId }));
      }
      // placing === 'road' - use settlementNode from phase
      const edges = getRoadPossibilities(state, color, true, phase.settlementNode);
      return edges.map((edge) => ({ type: 'buildRoad' as const, edge }));
    }

    case 'roll':
      return [{ type: 'rollDice' }];

    case 'main': {
      const actions: GameAction[] = [];

      // Settlements
      const settlements = getSettlementPossibilities(state, color, false);
      for (const nodeId of settlements) {
        actions.push({ type: 'buildSettlement', nodeId });
      }

      // Roads
      const roads = getRoadPossibilities(state, color, false);
      for (const edge of roads) {
        actions.push({ type: 'buildRoad', edge });
      }

      // Cities
      const cities = getCityPossibilities(state, color);
      for (const nodeId of cities) {
        actions.push({ type: 'buildCity', nodeId });
      }

      // Maritime trades
      const trades = getMaritimeTradePossibilities(state, color);
      for (const trade of trades) {
        actions.push(trade);
      }

      // End turn always available in main phase
      actions.push({ type: 'endTurn' });

      return actions;
    }

    case 'gameOver':
      return [];
  }
}
