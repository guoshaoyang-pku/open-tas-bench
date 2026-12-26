import type { BoardGraph, EdgeId, NodeId } from './types';

function normalizeEdge(a: NodeId, b: NodeId): EdgeId {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return `${lo}-${hi}`;
}

export class BoardGraphImpl implements BoardGraph {
  private adjacency: Map<NodeId, Set<NodeId>> = new Map();

  addNode(id: NodeId): void {
    if (!this.adjacency.has(id)) {
      this.adjacency.set(id, new Set());
    }
  }

  addEdge(a: NodeId, b: NodeId): void {
    this.addNode(a);
    this.addNode(b);
    this.adjacency.get(a)!.add(b);
    this.adjacency.get(b)!.add(a);
  }

  neighbors(nodeId: NodeId): ReadonlyArray<NodeId> {
    const set = this.adjacency.get(nodeId);
    if (!set) return [];
    return [...set];
  }

  hasEdge(a: NodeId, b: NodeId): boolean {
    const set = this.adjacency.get(a);
    if (!set) return false;
    return set.has(b);
  }

  edgesOf(nodeId: NodeId): ReadonlyArray<EdgeId> {
    const set = this.adjacency.get(nodeId);
    if (!set) return [];
    return [...set].map((neighbor) => normalizeEdge(nodeId, neighbor));
  }

  allNodes(): ReadonlyArray<NodeId> {
    return [...this.adjacency.keys()];
  }

  allEdges(): ReadonlyArray<EdgeId> {
    const seen = new Set<EdgeId>();
    for (const [node, neighbors] of this.adjacency) {
      for (const neighbor of neighbors) {
        seen.add(normalizeEdge(node, neighbor));
      }
    }
    return [...seen];
  }

  nodeCount(): number {
    return this.adjacency.size;
  }

  edgeCount(): number {
    return this.allEdges().length;
  }
}
