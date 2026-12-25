import type { Rect } from '../types.ts';
import type { Vec2 } from '../../utils/math.ts';
import { clamp, distance } from '../../utils/math.ts';

export interface CircleCollision {
  colliding: boolean;
  normal: Vec2; // points away from the rect/circle, toward the ball
  penetration: number;
}

const NO_HIT: CircleCollision = { colliding: false, normal: { x: 0, y: 0 }, penetration: 0 };

/** Closest-point circle vs axis-aligned rect collision test. */
export const circleRectCollision = (
  center: Vec2,
  radius: number,
  rect: Rect
): CircleCollision => {
  const closestX = clamp(center.x, rect.x, rect.x + rect.width);
  const closestY = clamp(center.y, rect.y, rect.y + rect.height);
  const dx = center.x - closestX;
  const dy = center.y - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq > radius * radius) return NO_HIT;

  const dist = Math.sqrt(distSq);
  if (dist === 0) {
    // Center is inside the rect — push out along the shortest axis.
    const left = center.x - rect.x;
    const right = rect.x + rect.width - center.x;
    const top = center.y - rect.y;
    const bottom = rect.y + rect.height - center.y;
    const min = Math.min(left, right, top, bottom);
    if (min === left) return { colliding: true, normal: { x: -1, y: 0 }, penetration: radius + left };
    if (min === right) return { colliding: true, normal: { x: 1, y: 0 }, penetration: radius + right };
    if (min === top) return { colliding: true, normal: { x: 0, y: -1 }, penetration: radius + top };
    return { colliding: true, normal: { x: 0, y: 1 }, penetration: radius + bottom };
  }

  return {
    colliding: true,
    normal: { x: dx / dist, y: dy / dist },
    penetration: radius - dist,
  };
};

export const circleCircleCollision = (
  a: Vec2,
  radiusA: number,
  b: Vec2,
  radiusB: number
): CircleCollision => {
  const dist = distance(a, b);
  const combined = radiusA + radiusB;
  if (dist >= combined) return NO_HIT;
  if (dist === 0) return { colliding: true, normal: { x: 0, y: -1 }, penetration: combined };
  return {
    colliding: true,
    normal: { x: (a.x - b.x) / dist, y: (a.y - b.y) / dist },
    penetration: combined - dist,
  };
};

/** Distance from a point to a segment, plus the closest point on it. */
export const pointToSegment = (
  point: Vec2,
  a: Vec2,
  b: Vec2
): { distance: number; closest: Vec2 } => {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lengthSq = abx * abx + aby * aby;
  let t = lengthSq === 0 ? 0 : ((point.x - a.x) * abx + (point.y - a.y) * aby) / lengthSq;
  t = clamp(t, 0, 1);
  const closest = { x: a.x + abx * t, y: a.y + aby * t };
  return { distance: distance(point, closest), closest };
};
