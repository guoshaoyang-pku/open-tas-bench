import type { BoardGraph, Building, EdgeId, NodeId, PlayerColor } from './types';

/**
 * Parse an EdgeId string "a-b" into its two node endpoints.
 */
function parseEdge(edgeId: EdgeId): [NodeId, NodeId] {
  const parts = edgeId.split('-');
  return [Number(parts[0]), Number(parts[1])];
}

/**
 * Calculate the longest road length for a given player color.
 *
 * Algorithm:
 * 1. Collect all edges owned by the player.
 * 2. Build an adjacency map of only the player's roads.
 * 3. Identify nodes where an opponent's building splits the network.
 * 4. Run DFS from every node in the player's road network,
 *    tracking visited edges (not nodes). Return max depth.
 */
export function calculateLongestRoad(
  roads: Record<string, PlayerColor>,
  buildings: Record<string, Building>,
  _graph: BoardGraph,
  color: PlayerColor,
): number {
  // Collect edges owned by this player
  const playerEdges: EdgeId[] = [];
  for (const edgeId of Object.keys(roads)) {
    if (roads[edgeId] === color) {
      playerEdges.push(edgeId);
    }
  }

  if (playerEdges.length === 0) return 0;

  // Build adjacency: node -> list of { neighbor, edgeId }
  const adjacency = new Map<NodeId, Array<{ neighbor: NodeId; edgeId: EdgeId }>>();

  function addAdj(a: NodeId, b: NodeId, edgeId: EdgeId): void {
    if (!adjacency.has(a)) adjacency.set(a, []);
    adjacency.get(a)!.push({ neighbor: b, edgeId });
  }

  for (const edgeId of playerEdges) {
    const [a, b] = parseEdge(edgeId);
    addAdj(a, b, edgeId);
    addAdj(b, a, edgeId);
  }

  // Identify blocking nodes: nodes with an opponent's building
  const blockingNodes = new Set<NodeId>();
  for (const nodeIdStr of Object.keys(buildings)) {
    const building = buildings[nodeIdStr];
    if (building !== undefined && building.owner !== color) {
      blockingNodes.add(Number(nodeIdStr));
    }
  }

  // DFS tracking visited edges, returning max path length from startNode
  function dfs(node: NodeId, visitedEdges: Set<EdgeId>): number {
    const neighbors = adjacency.get(node);
    if (neighbors === undefined) return 0;

    let maxLen = 0;

    for (const { neighbor, edgeId } of neighbors) {
      if (visitedEdges.has(edgeId)) continue;

      visitedEdges.add(edgeId);

      let len: number;
      if (blockingNodes.has(neighbor)) {
        // Road reaches the blocking node but cannot continue past it
        len = 1;
      } else {
        len = 1 + dfs(neighbor, visitedEdges);
      }

      if (len > maxLen) maxLen = len;
      visitedEdges.delete(edgeId);
    }

    return maxLen;
  }

  // Try starting DFS from every node in the player's road network
  let longest = 0;

  for (const node of adjacency.keys()) {
    const result = dfs(node, new Set<EdgeId>());
    if (result > longest) longest = result;
  }

  return longest;
}
