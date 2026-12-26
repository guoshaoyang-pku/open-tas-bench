import type {
  Board,
  BoardNode,
  EdgeId,
  EdgeRef,
  HexTile,
  NodeId,
  NodeRef,
  PortType,
} from './types';
import { generateBoardCoords, cubeCoordKey, cubeNeighbor } from './hex-math';
import { cubeToAxial } from './hex-math';
import { createRng } from '../utils/random';
import { BoardGraphImpl } from './board-graph';
import {
  TERRAIN_DISTRIBUTION,
  NUMBER_TOKENS,
  NEIGHBOR_NODE_MAP,
  EDGE_TO_NODES,
  EDGE_REFS,
  DIRECTIONS,
  PORT_DEFINITIONS,
} from './board-constants';

export function makeEdgeId(a: NodeId, b: NodeId): EdgeId {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return `${lo}-${hi}`;
}

export function parseEdgeId(id: EdgeId): [NodeId, NodeId] {
  const parts = id.split('-');
  return [Number(parts[0]), Number(parts[1])];
}

export function getNodesForTile(tile: HexTile): NodeId[] {
  const refs: NodeRef[] = [
    'north', 'northeast', 'southeast', 'south', 'southwest', 'northwest',
  ];
  return refs.map((ref) => tile.nodes[ref]);
}

export function getAdjacentTiles(board: Board, nodeId: NodeId): HexTile[] {
  return board.tiles.filter((tile) => {
    const nodes = getNodesForTile(tile);
    return nodes.includes(nodeId);
  });
}

export function createBoard(seed: number): Board {
  const coords = generateBoardCoords(2);
  const rng = createRng(seed);

  // Shuffle terrain and assign to hexes
  const terrains = rng.shuffle(TERRAIN_DISTRIBUTION);

  // Track which coord maps to which tile (for neighbor lookups)
  const coordToTile = new Map<string, HexTile>();
  const tiles: HexTile[] = [];
  let nextNodeId = 0;
  let numberTokenIndex = 0;

  for (let i = 0; i < coords.length; i++) {
    const coord = coords[i]!;
    const terrain = terrains[i]!;
    const key = cubeCoordKey(coord);

    // Assign number token (skip desert)
    let tileNumber: number | null = null;
    if (terrain !== 'desert') {
      tileNumber = NUMBER_TOKENS[numberTokenIndex]!;
      numberTokenIndex++;
    }

    // Initialize nodes — will be filled by stitching
    const nodes: Record<string, NodeId> = {};

    // Check each direction for an existing neighbor
    for (const dir of DIRECTIONS) {
      const neighborCoord = cubeNeighbor(coord, dir);
      const neighborKey = cubeCoordKey(neighborCoord);
      const neighborTile = coordToTile.get(neighborKey);

      if (neighborTile) {
        // Stitch shared nodes from neighbor
        const mappings = NEIGHBOR_NODE_MAP[dir];
        for (const { ownRef, neighborRef } of mappings) {
          nodes[ownRef] = neighborTile.nodes[neighborRef];
        }
      }
    }

    // Assign new IDs to any NodeRefs still unassigned
    const allNodeRefs: NodeRef[] = [
      'north', 'northeast', 'southeast', 'south', 'southwest', 'northwest',
    ];
    for (const ref of allNodeRefs) {
      if (nodes[ref] === undefined) {
        nodes[ref] = nextNodeId;
        nextNodeId++;
      }
    }

    // Build edges from EDGE_TO_NODES
    const edges: Record<string, EdgeId> = {};
    for (const edgeRef of EDGE_REFS) {
      const [nRef1, nRef2] = EDGE_TO_NODES[edgeRef];
      const n1 = nodes[nRef1]!;
      const n2 = nodes[nRef2]!;
      edges[edgeRef] = makeEdgeId(n1, n2);
    }

    const tile: HexTile = {
      id: i,
      coord: cubeToAxial(coord),
      terrain,
      number: tileNumber,
      nodes: nodes as Record<NodeRef, NodeId>,
      edges: edges as Record<EdgeRef, EdgeId>,
    };

    tiles.push(tile);
    coordToTile.set(key, tile);
  }

  // Build graph from all tiles
  const graph = new BoardGraphImpl();
  for (const tile of tiles) {
    const nodeIds = getNodesForTile(tile);
    for (const nid of nodeIds) {
      graph.addNode(nid);
    }
    for (const edgeRef of EDGE_REFS) {
      const [nRef1, nRef2] = EDGE_TO_NODES[edgeRef];
      const n1 = tile.nodes[nRef1];
      const n2 = tile.nodes[nRef2];
      graph.addEdge(n1, n2);
    }
  }

  // Build portNodes from PORT_DEFINITIONS
  const portNodes: Record<string, PortType> = {};

  // We need coord-to-tile lookup using cube coords for ports
  // Rebuild a cube coord map since tiles store axial coords
  const cubeToTileMap = new Map<string, HexTile>();
  for (let i = 0; i < coords.length; i++) {
    cubeToTileMap.set(cubeCoordKey(coords[i]!), tiles[i]!);
  }

  for (const portDef of PORT_DEFINITIONS) {
    const pKey = cubeCoordKey(portDef.coord);
    const tile = cubeToTileMap.get(pKey);
    if (!tile) continue; // port coord not on board (shouldn't happen)

    for (const nodeRef of portDef.nodes) {
      const nodeId = tile.nodes[nodeRef];
      portNodes[String(nodeId)] = portDef.type;
    }
  }

  // Build nodes Record
  const boardNodes: Record<string, BoardNode> = {};
  for (const nodeId of graph.allNodes()) {
    boardNodes[String(nodeId)] = {
      id: nodeId,
      port: portNodes[String(nodeId)] ?? null,
    };
  }

  return {
    tiles,
    nodes: boardNodes,
    buildings: {},
    roads: {},
    graph,
    portNodes,
  };
}
