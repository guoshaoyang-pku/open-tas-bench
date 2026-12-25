import { PHYSICS } from '../../constants/config.ts';
import type { GravityDirection } from '../types.ts';
import { GRAVITY_VECTORS } from '../types.ts';
import type { Vec2 } from '../../utils/math.ts';
import { clamp } from '../../utils/math.ts';

/**
 * Integrates velocity for one fixed timestep. Acceleration is applied along
 * the gravity axis; the perpendicular axis decays via drag so that momentum
 * from a previous gravity direction bleeds off smoothly instead of cutting
 * instantly — this is the main source of "weighty" game feel.
 */
export const integrateVelocity = (
  velocity: Vec2,
  gravity: GravityDirection,
  dt: number,
  extraForce: Vec2 = { x: 0, y: 0 }
): Vec2 => {
  const g = GRAVITY_VECTORS[gravity];
  const isVertical = g.y !== 0;

  let vx = velocity.x + extraForce.x * dt;
  let vy = velocity.y + extraForce.y * dt;

  if (isVertical) {
    vy += g.y * PHYSICS.gravityAcceleration * dt;
    vx *= Math.max(0, 1 - PHYSICS.linearDrag * dt);
  } else {
    vx += g.x * PHYSICS.gravityAcceleration * dt;
    vy *= Math.max(0, 1 - PHYSICS.linearDrag * dt);
  }

  if (Math.abs(vx) < PHYSICS.stopThreshold) vx = 0;
  if (Math.abs(vy) < PHYSICS.stopThreshold) vy = 0;

  const speed = Math.hypot(vx, vy);
  if (speed > PHYSICS.maxVelocity) {
    const scale = PHYSICS.maxVelocity / speed;
    vx *= scale;
    vy *= scale;
  }

  return { x: vx, y: vy };
};

export const integratePosition = (position: Vec2, velocity: Vec2, dt: number): Vec2 => ({
  x: position.x + velocity.x * dt,
  y: position.y + velocity.y * dt,
});

// Below this incoming normal speed, treat the impact as inelastic instead of
// bouncy — otherwise a ball resting under constant gravity re-bounces forever
// at ever-smaller amplitude and never actually settles onto a surface.
const SETTLE_SPEED = 170;

/** Reflects velocity off a collision normal, absorbing energy via restitution/friction. */
export const resolveBounce = (velocity: Vec2, normal: Vec2): Vec2 => {
  const dot = velocity.x * normal.x + velocity.y * normal.y;
  if (dot >= 0) return velocity; // moving away already

  const restitution = -dot < SETTLE_SPEED ? 0 : PHYSICS.restitution;
  const reflectedX = velocity.x - (1 + restitution) * dot * normal.x;
  const reflectedY = velocity.y - (1 + restitution) * dot * normal.y;

  // Extra damping tangential to the normal so the ball settles instead of
  // sliding forever along a wall it's being pressed into by gravity.
  const tangentX = reflectedX - normal.x * (reflectedX * normal.x + reflectedY * normal.y);
  const tangentY = reflectedY - normal.y * (reflectedX * normal.x + reflectedY * normal.y);
  const normalX = reflectedX - tangentX;
  const normalY = reflectedY - tangentY;

  return {
    x: normalX + tangentX * PHYSICS.wallFriction,
    y: normalY + tangentY * PHYSICS.wallFriction,
  };
};

export const clampToWorld = (
  position: Vec2,
  radius: number,
  worldWidth: number,
  worldHeight: number
): Vec2 => ({
  x: clamp(position.x, radius, worldWidth - radius),
  y: clamp(position.y, radius, worldHeight - radius),
});
