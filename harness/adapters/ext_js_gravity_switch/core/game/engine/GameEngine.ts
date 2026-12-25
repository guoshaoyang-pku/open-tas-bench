import { BALL_RADIUS, WORLD_HEIGHT, WORLD_WIDTH } from '../../constants/dimensions.ts';
import { PHYSICS } from '../../constants/config.ts';
import { circleCircleCollision, circleRectCollision } from './Collision.ts';
import { clampToWorld, integratePosition, integrateVelocity, resolveBounce } from './Physics.ts';
import type {
  BallState,
  DisappearingPlatformObject,
  EngineEvent,
  EngineSnapshot,
  GravityDirection,
  LaserObject,
  LevelDefinition,
  LevelObject,
  MovingObstacleObject,
  Rect,
} from '../types.ts';
import { distance, type Vec2 } from '../../utils/math.ts';

interface SolidShape {
  kind: 'rect' | 'circle';
  rect?: Rect;
  center?: Vec2;
  radius?: number;
  sourceId: string;
}

const triangleWave = (t: number): number => {
  const phase = t % 2;
  return phase <= 1 ? phase : 2 - phase;
};

export class GameEngine {
  level: LevelDefinition;
  ball: BallState;
  gravity: GravityDirection;
  elapsedMs = 0;
  moveCount = 0;
  private events: EngineEvent[] = [];
  private doorLocked: Record<string, boolean> = {};
  private laserOn: Record<string, boolean> = {};
  private platformSolid: Record<string, boolean> = {};
  private teleportCooldown: Record<string, number> = {};
  private globalCooldownMs = 0;

  constructor(level: LevelDefinition) {
    this.level = level;
    this.gravity = level.startGravity;
    this.ball = {
      position: { ...level.ball },
      velocity: { x: 0, y: 0 },
      status: 'idle',
      squash: 0,
      squashAxis: 'x',
    };
    for (const obj of level.objects) {
      if (obj.type === 'lockedDoor') this.doorLocked[obj.id] = true;
      if (obj.type === 'laser') this.laserOn[obj.id] = true;
      if (obj.type === 'disappearingPlatform') this.platformSolid[obj.id] = true;
    }
  }

  setGravity(direction: GravityDirection) {
    if (this.ball.status !== 'idle' && this.ball.status !== 'moving') return;
    const wasIdle = this.ball.status === 'idle';
    const changed = direction !== this.gravity;
    if (!changed && !wasIdle) return; // already moving in this direction — no-op

    this.gravity = direction;
    this.moveCount += 1;
    this.ball.squash = 1;
    this.ball.squashAxis = direction === 'up' || direction === 'down' ? 'y' : 'x';
    this.ball.status = 'moving';
    this.events.push({ type: 'gravityChanged', payload: direction, position: { ...this.ball.position } });
  }

  start() {
    if (this.ball.status === 'idle') this.ball.status = 'moving';
  }

  /** Advances simulation by a fixed timestep (seconds). Returns events fired this step. */
  step(dt: number): EngineEvent[] {
    this.events = [];
    if (this.ball.status !== 'moving') return this.events;

    this.elapsedMs += dt * 1000;
    this.ball.squash = Math.max(0, this.ball.squash - dt * 6);
    for (const key of Object.keys(this.teleportCooldown)) {
      this.teleportCooldown[key] = Math.max(0, this.teleportCooldown[key] - dt * 1000);
    }
    this.globalCooldownMs = Math.max(0, this.globalCooldownMs - dt * 1000);

    this.updateTimedObjects();

    const effectiveGravity = this.resolveGravityZone();
    const extraForce = this.computePortalPull();

    this.ball.velocity = integrateVelocity(this.ball.velocity, effectiveGravity, dt, extraForce);
    this.ball.position = integratePosition(this.ball.position, this.ball.velocity, dt);

    this.resolveWorldBounds();
    this.resolveCollisions();
    this.checkHazards();
    this.checkSwitches();
    this.checkTeleporters();
    this.checkPortal();

    return this.events;
  }

  private resolveGravityZone(): GravityDirection {
    for (const obj of this.level.objects) {
      if (obj.type !== 'gravityZone') continue;
      if (
        this.ball.position.x >= obj.x &&
        this.ball.position.x <= obj.x + obj.width &&
        this.ball.position.y >= obj.y &&
        this.ball.position.y <= obj.y + obj.height
      ) {
        return obj.direction;
      }
    }
    return this.gravity;
  }

  private computePortalPull(): Vec2 {
    const d = distance(this.ball.position, this.level.portal);
    if (d > PHYSICS.portalPullRadius || d < 1) return { x: 0, y: 0 };
    const strength = (1 - d / PHYSICS.portalPullRadius) * PHYSICS.portalPullStrength;
    return {
      x: ((this.level.portal.x - this.ball.position.x) / d) * strength,
      y: ((this.level.portal.y - this.ball.position.y) / d) * strength,
    };
  }

  private updateTimedObjects() {
    for (const obj of this.level.objects) {
      if (obj.type === 'laser') {
        this.laserOn[obj.id] = this.laserPhase(obj) < obj.onDurationMs;
      } else if (obj.type === 'disappearingPlatform') {
        this.platformSolid[obj.id] = this.platformPhase(obj) < obj.visibleDurationMs;
      }
    }
  }

  private laserPhase(obj: LaserObject): number {
    const cycle = obj.onDurationMs + obj.offDurationMs;
    return (this.elapsedMs + obj.startOffsetMs) % cycle;
  }

  private platformPhase(obj: DisappearingPlatformObject): number {
    const cycle = obj.visibleDurationMs + obj.hiddenDurationMs;
    return (this.elapsedMs + obj.startOffsetMs) % cycle;
  }

  private movingObstacleRect(obj: MovingObstacleObject): Rect {
    const dist = distance(obj.from, obj.to);
    if (dist === 0) return obj;
    const travelTime = dist / obj.speed;
    const t = triangleWave(this.elapsedMs / 1000 / travelTime);
    return {
      x: obj.from.x + (obj.to.x - obj.from.x) * t,
      y: obj.from.y + (obj.to.y - obj.from.y) * t,
      width: obj.width,
      height: obj.height,
    };
  }

  /** Public accessor for the UI layer: current world-space rect of a moving obstacle. */
  getDynamicRect(objectId: string): Rect | null {
    const obj = this.level.objects.find((o) => o.id === objectId);
    if (!obj || obj.type !== 'movingObstacle') return null;
    return this.movingObstacleRect(obj);
  }

  private solidShapes(): { shape: SolidShape; obj: LevelObject }[] {
    const shapes: { shape: SolidShape; obj: LevelObject }[] = [];
    for (const obj of this.level.objects) {
      if (obj.type === 'wall') {
        shapes.push({ shape: { kind: 'rect', rect: obj, sourceId: obj.id }, obj });
      } else if (obj.type === 'lockedDoor' && this.doorLocked[obj.id]) {
        shapes.push({ shape: { kind: 'rect', rect: obj, sourceId: obj.id }, obj });
      } else if (obj.type === 'disappearingPlatform' && this.platformSolid[obj.id]) {
        shapes.push({ shape: { kind: 'rect', rect: obj, sourceId: obj.id }, obj });
      } else if (obj.type === 'movingObstacle' && !obj.lethal) {
        shapes.push({ shape: { kind: 'rect', rect: this.movingObstacleRect(obj), sourceId: obj.id }, obj });
      } else if (obj.type === 'fakePortal') {
        shapes.push({
          shape: { kind: 'circle', center: { x: obj.x, y: obj.y }, radius: obj.radius, sourceId: obj.id },
          obj,
        });
      }
    }
    return shapes;
  }

  private resolveWorldBounds() {
    const clamped = clampToWorld(this.ball.position, BALL_RADIUS, WORLD_WIDTH, WORLD_HEIGHT);
    if (clamped.x !== this.ball.position.x) {
      this.ball.velocity = resolveBounce(this.ball.velocity, { x: clamped.x < this.ball.position.x ? 1 : -1, y: 0 });
    }
    if (clamped.y !== this.ball.position.y) {
      this.ball.velocity = resolveBounce(this.ball.velocity, { x: 0, y: clamped.y < this.ball.position.y ? 1 : -1 });
    }
    this.ball.position = clamped;
  }

  private resolveCollisions() {
    for (const { shape } of this.solidShapes()) {
      const hit =
        shape.kind === 'rect'
          ? circleRectCollision(this.ball.position, BALL_RADIUS, shape.rect!)
          : circleCircleCollision(this.ball.position, BALL_RADIUS, shape.center!, shape.radius!);

      if (!hit.colliding) continue;

      this.ball.position = {
        x: this.ball.position.x + hit.normal.x * hit.penetration,
        y: this.ball.position.y + hit.normal.y * hit.penetration,
      };
      const speedBefore = Math.hypot(this.ball.velocity.x, this.ball.velocity.y);
      this.ball.velocity = resolveBounce(this.ball.velocity, hit.normal);

      if (speedBefore > 120 && this.globalCooldownMs <= 0) {
        this.globalCooldownMs = 90;
        this.ball.squash = Math.min(1, speedBefore / PHYSICS.maxVelocity);
        this.ball.squashAxis = Math.abs(hit.normal.x) > Math.abs(hit.normal.y) ? 'x' : 'y';
        this.events.push({ type: 'wallHit', position: { ...this.ball.position } });
      }
    }
  }

  private checkHazards() {
    for (const obj of this.level.objects) {
      let hit = false;
      if (obj.type === 'spike') {
        hit = circleRectCollision(this.ball.position, BALL_RADIUS * 0.85, obj).colliding;
      } else if (obj.type === 'movingObstacle' && obj.lethal) {
        hit = circleRectCollision(this.ball.position, BALL_RADIUS * 0.85, this.movingObstacleRect(obj)).colliding;
      } else if (obj.type === 'laser' && this.laserOn[obj.id]) {
        hit = this.pointNearSegment(this.ball.position, obj.from, obj.to, obj.thickness / 2 + BALL_RADIUS * 0.8);
      }
      if (hit) {
        this.kill();
        return;
      }
    }
  }

  private pointNearSegment(p: Vec2, a: Vec2, b: Vec2, threshold: number): boolean {
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const lengthSq = abx * abx + aby * aby;
    let t = lengthSq === 0 ? 0 : ((p.x - a.x) * abx + (p.y - a.y) * aby) / lengthSq;
    t = Math.min(1, Math.max(0, t));
    const closest = { x: a.x + abx * t, y: a.y + aby * t };
    return distance(p, closest) <= threshold;
  }

  private kill() {
    this.ball.status = 'dead';
    this.events.push({ type: 'died', position: { ...this.ball.position } });
  }

  private checkSwitches() {
    for (const obj of this.level.objects) {
      if (obj.type !== 'switch') continue;
      const overlapping = distance(this.ball.position, { x: obj.x, y: obj.y }) <= obj.radius + BALL_RADIUS;
      if (overlapping && this.doorLocked[obj.targetDoorId]) {
        this.doorLocked[obj.targetDoorId] = false;
        this.events.push({ type: 'switchTriggered', payload: obj.id, position: { x: obj.x, y: obj.y } });
      }
    }
  }

  private checkTeleporters() {
    for (const obj of this.level.objects) {
      if (obj.type !== 'teleporter') continue;
      if ((this.teleportCooldown[obj.id] ?? 0) > 0) continue;
      const overlapping = distance(this.ball.position, { x: obj.x, y: obj.y }) <= obj.radius + BALL_RADIUS * 0.6;
      if (!overlapping) continue;

      const pair = this.level.objects.find(
        (o): o is typeof obj => o.type === 'teleporter' && o.id !== obj.id && o.pairId === obj.pairId
      );
      if (!pair) continue;

      this.ball.position = { x: pair.x, y: pair.y };
      this.ball.velocity = { x: this.ball.velocity.x * obj.exitVelocityScale, y: this.ball.velocity.y * obj.exitVelocityScale };
      this.teleportCooldown[obj.id] = 500;
      this.teleportCooldown[pair.id] = 500;
      this.events.push({ type: 'teleported', position: { ...this.ball.position } });
      return;
    }
  }

  private checkPortal() {
    const d = distance(this.ball.position, this.level.portal);
    if (d < PHYSICS.portalCaptureRadius) {
      this.ball.status = 'won';
      this.events.push({ type: 'won', position: { ...this.ball.position } });
    }
  }

  getSnapshot(): EngineSnapshot {
    return {
      ball: { ...this.ball, position: { ...this.ball.position }, velocity: { ...this.ball.velocity } },
      gravity: this.gravity,
      elapsedMs: this.elapsedMs,
      moveCount: this.moveCount,
      activeDoors: { ...this.doorLocked },
      activeLasers: { ...this.laserOn },
      activePlatforms: { ...this.platformSolid },
      status: this.ball.status,
    };
  }
}
