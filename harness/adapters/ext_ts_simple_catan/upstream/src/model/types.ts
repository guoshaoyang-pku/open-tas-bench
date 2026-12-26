// -- Enums & Literal Unions --

export type PlayerColor = 'red' | 'blue' | 'orange' | 'white';

export type Resource = 'wood' | 'brick' | 'sheep' | 'wheat' | 'ore';

export type Terrain =
  | 'forest'
  | 'hills'
  | 'pasture'
  | 'fields'
  | 'mountains'
  | 'desert';

export type BuildingType = 'settlement' | 'city';

export type NodeRef =
  | 'north'
  | 'northeast'
  | 'southeast'
  | 'south'
  | 'southwest'
  | 'northwest';

export type EdgeRef =
  | 'northeast'
  | 'east'
  | 'southeast'
  | 'southwest'
  | 'west'
  | 'northwest';

export type Direction =
  | 'northeast'
  | 'east'
  | 'southeast'
  | 'southwest'
  | 'west'
  | 'northwest';

// -- Coordinates --

export type AxialCoord = { q: number; r: number };

export type CubeCoord = { x: number; y: number; z: number };

// -- IDs --

export type NodeId = number;

export type EdgeId = string;

// -- Frequency Deck --

export type FreqDeck = [number, number, number, number, number];

// -- Port --

export type PortType =
  | { ratio: 2; resource: Resource }
  | { ratio: 3; resource: null };

// -- Building --

export type Building = { type: BuildingType; owner: PlayerColor };

// -- Hex Tile --

export type HexTile = {
  id: number;
  coord: AxialCoord;
  terrain: Terrain;
  number: number | null;
  nodes: Record<NodeRef, NodeId>;
  edges: Record<EdgeRef, EdgeId>;
};

// -- Board Node --

export type BoardNode = {
  id: NodeId;
  port: PortType | null;
};

// -- Board Graph (interface placeholder for Phase 2) --

export type BoardGraph = {
  neighbors(nodeId: NodeId): ReadonlyArray<NodeId>;
  hasEdge(a: NodeId, b: NodeId): boolean;
  edgesOf(nodeId: NodeId): ReadonlyArray<EdgeId>;
  allNodes(): ReadonlyArray<NodeId>;
  allEdges(): ReadonlyArray<EdgeId>;
  nodeCount(): number;
  edgeCount(): number;
};

// -- Board --

export type Board = {
  tiles: HexTile[];
  nodes: Record<string, BoardNode>;
  buildings: Record<string, Building>;
  roads: Record<string, PlayerColor>;
  graph: BoardGraph;
  portNodes: Record<string, PortType>;
};

// -- Player State --

export type PlayerState = {
  color: PlayerColor;
  resources: FreqDeck;
  roadsBuilt: number;
  settlementsBuilt: number;
  citiesBuilt: number;
  longestRoadLength: number;
  victoryPoints: number;
};

// -- Game Phase (discriminated union) --

export type SetupPhase =
  | { type: 'setup'; round: 1 | 2; playerIndex: number; placing: 'settlement' }
  | { type: 'setup'; round: 1 | 2; playerIndex: number; placing: 'road'; settlementNode: NodeId };

export type GamePhase =
  | SetupPhase
  | { type: 'roll' }
  | { type: 'main' }
  | { type: 'gameOver'; winner: PlayerColor };

// -- Game State --

export type GameState = {
  board: Board;
  players: PlayerState[];
  phase: GamePhase;
  currentPlayerIndex: number;
  bank: FreqDeck;
  turnNumber: number;
  longestRoadHolder: PlayerColor | null;
  diceRoll: [number, number] | null;
};

// -- Constants --

export const PLAYER_COLORS = ['red', 'blue', 'orange', 'white'] as const;

export const ALL_RESOURCES = ['wood', 'brick', 'sheep', 'wheat', 'ore'] as const;
