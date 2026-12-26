import type { FreqDeck, Resource, Terrain } from './types';

export const RESOURCE_INDEX: Record<Resource, number> = {
  wood: 0,
  brick: 1,
  sheep: 2,
  wheat: 3,
  ore: 4,
};

export const ROAD_COST: FreqDeck = [1, 1, 0, 0, 0];

export const SETTLEMENT_COST: FreqDeck = [1, 1, 1, 1, 0];

export const CITY_COST: FreqDeck = [0, 0, 0, 2, 3];

export const INITIAL_BANK: FreqDeck = [19, 19, 19, 19, 19];

export const TERRAIN_TO_RESOURCE: Record<Terrain, Resource | null> = {
  forest: 'wood',
  hills: 'brick',
  pasture: 'sheep',
  fields: 'wheat',
  mountains: 'ore',
  desert: null,
};

export function emptyDeck(): FreqDeck {
  return [0, 0, 0, 0, 0];
}

export function freqdeckAdd(a: FreqDeck, b: FreqDeck): FreqDeck {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3], a[4] + b[4]];
}

export function freqdeckSubtract(a: FreqDeck, b: FreqDeck): FreqDeck {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3], a[4] - b[4]];
}

export function freqdeckContains(deck: FreqDeck, cost: FreqDeck): boolean {
  return (
    deck[0] >= cost[0] &&
    deck[1] >= cost[1] &&
    deck[2] >= cost[2] &&
    deck[3] >= cost[3] &&
    deck[4] >= cost[4]
  );
}

export function freqdeckTotal(d: FreqDeck): number {
  return d[0] + d[1] + d[2] + d[3] + d[4];
}

export function freqdeckGet(d: FreqDeck, r: Resource): number {
  return d[RESOURCE_INDEX[r]]!;
}

export function freqdeckSet(d: FreqDeck, r: Resource, value: number): FreqDeck {
  const result: FreqDeck = [...d];
  result[RESOURCE_INDEX[r]] = value;
  return result;
}
