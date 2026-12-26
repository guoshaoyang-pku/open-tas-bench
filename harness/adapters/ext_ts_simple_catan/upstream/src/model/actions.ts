import type { EdgeId, NodeId, Resource } from './types';

export type GameAction =
  | { type: 'buildSettlement'; nodeId: NodeId }
  | { type: 'buildRoad'; edge: EdgeId }
  | { type: 'buildCity'; nodeId: NodeId }
  | { type: 'rollDice' }
  | { type: 'endTurn' }
  | { type: 'maritimeTrade'; give: Resource; receive: Resource; ratio: number };
