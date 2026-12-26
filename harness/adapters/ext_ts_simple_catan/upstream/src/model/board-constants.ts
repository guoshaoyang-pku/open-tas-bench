import type {
  CubeCoord,
  Direction,
  EdgeRef,
  NodeRef,
  PortType,
  Terrain,
} from './types';

// 19 tiles: 4 forest, 4 pasture, 4 fields, 3 hills, 3 mountains, 1 desert
export const TERRAIN_DISTRIBUTION: Terrain[] = [
  'forest', 'forest', 'forest', 'forest',
  'pasture', 'pasture', 'pasture', 'pasture',
  'fields', 'fields', 'fields', 'fields',
  'hills', 'hills', 'hills',
  'mountains', 'mountains', 'mountains',
  'desert',
];

// 18 number tokens (standard spiral placement, skipping desert)
export const NUMBER_TOKENS: number[] = [
  5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11,
];

// For each hex direction, which two NodeRefs are shared with the neighbor
// NOTE: Direction names in UNIT_VECTORS map to these pixel offsets (with Y increasing downward):
//   'east'      -> (1.5,  0.866) = lower-right
//   'west'      -> (-1.5, -0.866) = upper-left
//   'northeast' -> (1.5, -0.866) = upper-right
//   'southwest' -> (-1.5, 0.866) = lower-left
//   'northwest' -> (0, -1.732) = straight up
//   'southeast' -> (0,  1.732) = straight down
// NodeRef names map to corners via NODE_REF_TO_CORNER_INDEX (in layout.ts):
//   'north'     -> i=2 (120°) -> (-0.5, 0.866) = lower-left
//   'northeast' -> i=1 (60°)  -> (0.5, 0.866) = lower-right
//   'southeast' -> i=0 (0°)   -> (1, 0) = rightmost
//   'south'     -> i=5 (300°) -> (0.5, -0.866) = upper-right
//   'southwest' -> i=4 (240°) -> (-0.5, -0.866) = upper-left
//   'northwest' -> i=3 (180°) -> (-1, 0) = leftmost
export const NEIGHBOR_NODE_MAP: Record<
  Direction,
  Array<{ ownRef: NodeRef; neighborRef: NodeRef }>
> = {
  east: [
    { ownRef: 'northeast', neighborRef: 'northwest' },
    { ownRef: 'southeast', neighborRef: 'southwest' },
  ],
  west: [
    { ownRef: 'northwest', neighborRef: 'northeast' },
    { ownRef: 'southwest', neighborRef: 'southeast' },
  ],
  northeast: [
    { ownRef: 'southeast', neighborRef: 'north' },
    { ownRef: 'south', neighborRef: 'northwest' },
  ],
  southeast: [
    { ownRef: 'northeast', neighborRef: 'south' },
    { ownRef: 'north', neighborRef: 'southwest' },
  ],
  southwest: [
    { ownRef: 'north', neighborRef: 'southeast' },
    { ownRef: 'northwest', neighborRef: 'south' },
  ],
  northwest: [
    { ownRef: 'southwest', neighborRef: 'north' },
    { ownRef: 'south', neighborRef: 'northeast' },
  ],
};

// For each direction, which own edge is shared with which neighbor edge
export const NEIGHBOR_EDGE_MAP: Record<
  Direction,
  { ownRef: EdgeRef; neighborRef: EdgeRef }
> = {
  east: { ownRef: 'east', neighborRef: 'west' },
  west: { ownRef: 'west', neighborRef: 'east' },
  northeast: { ownRef: 'northeast', neighborRef: 'southwest' },
  southeast: { ownRef: 'southeast', neighborRef: 'northwest' },
  southwest: { ownRef: 'southwest', neighborRef: 'northeast' },
  northwest: { ownRef: 'northwest', neighborRef: 'southeast' },
};

export const OPPOSITE_DIRECTION: Record<Direction, Direction> = {
  east: 'west',
  west: 'east',
  northeast: 'southwest',
  southwest: 'northeast',
  northwest: 'southeast',
  southeast: 'northwest',
};

// Probability dots for each dice total
export const DICE_PROBABILITIES: Record<number, number> = {
  2: 1,
  3: 2,
  4: 3,
  5: 4,
  6: 5,
  8: 5,
  9: 4,
  10: 3,
  11: 2,
  12: 1,
};

// 9 ports: 4 generic 3:1, 5 specific 2:1 (one per resource)
// Standard Catan port positions using cube coordinates and directions
export type PortDefinition = {
  coord: CubeCoord;
  direction: Direction;
  nodes: [NodeRef, NodeRef];
  type: PortType;
  labelOffset: { x: number; y: number }; // offset from edge midpoint for label placement
};

// Port definitions on outer ring hexes.
// `direction` = outward-facing direction (no neighbor there).
// `nodes` = the two NodeRefs on the edge facing that direction.
//
// IMPORTANT: NodeRef names vs screen positions (Y increases downward):
//   'south' → i=5 (300°) → upper-right corner
//   'southeast' → i=0 (0°) → rightmost corner
//   'northeast' → i=1 (60°) → lower-right corner
//   'north' → i=2 (120°) → lower-left corner
//   'northwest' → i=3 (180°) → leftmost corner
//   'southwest' → i=4 (240°) → upper-left corner
//
// Edge NodeRefs by outward direction:
//   northeast (upper-right): ['south', 'southeast']
//   east (lower-right): ['southeast', 'northeast']
//   southeast (down): ['northeast', 'north']
//   southwest (lower-left): ['north', 'northwest']
//   west (upper-left): ['northwest', 'southwest']
//   northwest (up): ['southwest', 'south']
export const PORT_DEFINITIONS: PortDefinition[] = [
  // Going clockwise around the board starting from top
  // 1. 3:1 generic — top hex, facing northeast (upper-right edge)
  {
    coord: { x: 0, y: 2, z: -2 },
    direction: 'northeast',
    nodes: ['south', 'southeast'],
    type: { ratio: 3, resource: null },
    labelOffset: { x: 20, y: -55 },
  },
  // 2. 2:1 wheat — top-right upper, facing northeast (upper-right edge)
  {
    coord: { x: 1, y: 1, z: -2 },
    direction: 'northeast',
    nodes: ['south', 'southeast'],
    type: { ratio: 2, resource: 'wheat' },
    labelOffset: { x: 55, y: -25 },
  },
  // 3. 2:1 ore — right hex, facing east (lower-right edge)
  {
    coord: { x: 2, y: -1, z: -1 },
    direction: 'east',
    nodes: ['southeast', 'northeast'],
    type: { ratio: 2, resource: 'ore' },
    labelOffset: { x: 60, y: 0 },
  },
  // 4. 3:1 generic — bottom-right upper, facing southeast (bottom edge)
  {
    coord: { x: 2, y: -2, z: 0 },
    direction: 'southeast',
    nodes: ['northeast', 'north'],
    type: { ratio: 3, resource: null },
    labelOffset: { x: 55, y: 30 },
  },
  // 5. 2:1 sheep — bottom-right lower, facing southeast (bottom edge)
  {
    coord: { x: 1, y: -2, z: 1 },
    direction: 'southeast',
    nodes: ['northeast', 'north'],
    type: { ratio: 2, resource: 'sheep' },
    labelOffset: { x: 25, y: 55 },
  },
  // 6. 3:1 generic — bottom hex, facing southwest (lower-left edge)
  {
    coord: { x: -1, y: -1, z: 2 },
    direction: 'southwest',
    nodes: ['north', 'northwest'],
    type: { ratio: 3, resource: null },
    labelOffset: { x: -25, y: 55 },
  },
  // 7. 2:1 brick — bottom-left lower, facing west (upper-left edge)
  {
    coord: { x: -2, y: 0, z: 2 },
    direction: 'west',
    nodes: ['northwest', 'southwest'],
    type: { ratio: 2, resource: 'brick' },
    labelOffset: { x: -60, y: 25 },
  },
  // 8. 2:1 wood — left hex, facing west (upper-left edge)
  {
    coord: { x: -2, y: 2, z: 0 },
    direction: 'west',
    nodes: ['northwest', 'southwest'],
    type: { ratio: 2, resource: 'wood' },
    labelOffset: { x: -60, y: -25 },
  },
  // 9. 3:1 generic — top-left, facing northwest (top edge)
  {
    coord: { x: -1, y: 2, z: -1 },
    direction: 'northwest',
    nodes: ['southwest', 'south'],
    type: { ratio: 3, resource: null },
    labelOffset: { x: -25, y: -55 },
  },
];

// Map EdgeRef to the two NodeRefs that form that edge
// Flat-top hex: edges are between adjacent node positions
export const EDGE_TO_NODES: Record<EdgeRef, [NodeRef, NodeRef]> = {
  northeast: ['north', 'northeast'],
  east: ['northeast', 'southeast'],
  southeast: ['southeast', 'south'],
  southwest: ['south', 'southwest'],
  west: ['southwest', 'northwest'],
  northwest: ['northwest', 'north'],
};

// All six node refs in clockwise order (flat-top hex)
export const NODE_REFS: readonly NodeRef[] = [
  'north', 'northeast', 'southeast', 'south', 'southwest', 'northwest',
] as const;

// All six edge refs in clockwise order (flat-top hex)
export const EDGE_REFS: readonly EdgeRef[] = [
  'northeast', 'east', 'southeast', 'southwest', 'west', 'northwest',
] as const;

// All six directions
export const DIRECTIONS: readonly Direction[] = [
  'east', 'west', 'northeast', 'southeast', 'southwest', 'northwest',
] as const;
