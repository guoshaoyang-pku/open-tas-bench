import type { AxialCoord, CubeCoord, Direction } from './types';

export const UNIT_VECTORS: Record<Direction, CubeCoord> = {
  east: { x: 1, y: -1, z: 0 },
  west: { x: -1, y: 1, z: 0 },
  northeast: { x: 1, y: 0, z: -1 },
  southwest: { x: -1, y: 0, z: 1 },
  northwest: { x: 0, y: 1, z: -1 },
  southeast: { x: 0, y: -1, z: 1 },
};

export function cubeAdd(a: CubeCoord, b: CubeCoord): CubeCoord {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function cubeToAxial(c: CubeCoord): AxialCoord {
  return { q: c.x, r: c.z };
}

export function axialToCube(a: AxialCoord): CubeCoord {
  return { x: a.q, y: -a.q - a.r, z: a.r };
}

export function cubeNeighbor(c: CubeCoord, dir: Direction): CubeCoord {
  return cubeAdd(c, UNIT_VECTORS[dir]);
}

export function cubeDistance(a: CubeCoord, b: CubeCoord): number {
  return Math.max(
    Math.abs(a.x - b.x),
    Math.abs(a.y - b.y),
    Math.abs(a.z - b.z),
  );
}

export function generateBoardCoords(layers: number): CubeCoord[] {
  const results: CubeCoord[] = [];
  for (let x = -layers; x <= layers; x++) {
    for (let y = -layers; y <= layers; y++) {
      const z = -x - y;
      if (Math.abs(z) <= layers) {
        results.push({ x: x || 0, y: y || 0, z: z || 0 });
      }
    }
  }
  return results;
}

const SQRT3 = Math.sqrt(3);

export function axialToPixel(
  coord: AxialCoord,
  size: number,
): { x: number; y: number } {
  const x = size * (3 / 2) * coord.q;
  const y = size * ((SQRT3 / 2) * coord.q + SQRT3 * coord.r);
  return { x, y };
}

export function hexCorner(
  center: { x: number; y: number },
  size: number,
  i: number,
): { x: number; y: number } {
  const angleDeg = 60 * i;
  const angleRad = (Math.PI / 180) * angleDeg;
  return {
    x: center.x + size * Math.cos(angleRad),
    y: center.y + size * Math.sin(angleRad),
  };
}

export function cubeCoordKey(c: CubeCoord): string {
  return `${c.x},${c.y},${c.z}`;
}
