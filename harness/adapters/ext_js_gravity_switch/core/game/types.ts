import type { Vec2 } from '../utils/math.ts';

export type GravityDirection = 'up' | 'down' | 'left' | 'right';

export const GRAVITY_VECTORS: Record<GravityDirection, Vec2> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

export interface Rect {
  x: number; // top-left, world space
  y: number;
  width: number;
  height: number;
}

// ---- Level objects -------------------------------------------------------

export interface WallObject extends Rect {
  type: 'wall';
  id: string;
}

export interface SpikeObject extends Rect {
  type: 'spike';
  id: string;
  /** Which side the spikes point out from (visual + hitbox bias). */
  facing: GravityDirection;
}

export interface MovingObstacleObject extends Rect {
  type: 'movingObstacle';
  id: string;
  from: Vec2;
  to: Vec2;
  speed: number; // world units / second
  lethal: boolean;
}

export interface LaserObject {
  type: 'laser';
  id: string;
  from: Vec2;
  to: Vec2;
  thickness: number;
  onDurationMs: number;
  offDurationMs: number;
  startOffsetMs: number;
}

export interface SwitchObject {
  type: 'switch';
  id: string;
  x: number;
  y: number;
  radius: number;
  targetDoorId: string;
}

export interface LockedDoorObject extends Rect {
  type: 'lockedDoor';
  id: string;
}

export interface GravityZoneObject extends Rect {
  type: 'gravityZone';
  id: string;
  direction: GravityDirection;
}

export interface TeleporterObject {
  type: 'teleporter';
  id: string;
  x: number;
  y: number;
  radius: number;
  pairId: string;
  exitVelocityScale: number;
}

export interface DisappearingPlatformObject extends Rect {
  type: 'disappearingPlatform';
  id: string;
  visibleDurationMs: number;
  hiddenDurationMs: number;
  startOffsetMs: number;
}

export interface FakePortalObject {
  type: 'fakePortal';
  id: string;
  x: number;
  y: number;
  radius: number;
}

export type LevelObject =
  | WallObject
  | SpikeObject
  | MovingObstacleObject
  | LaserObject
  | SwitchObject
  | LockedDoorObject
  | GravityZoneObject
  | TeleporterObject
  | DisappearingPlatformObject
  | FakePortalObject;

export type LevelObjectType = LevelObject['type'];

// ---- Level definition ------------------------------------------------------

export interface TutorialHint {
  moveIndex: number; // 0 = before the player's first move
  text: string;
  highlightDirection?: GravityDirection;
}

export interface SolutionStep {
  direction: GravityDirection;
  /** Milliseconds after level start (or after the previous step) this move should fire at. */
  atMs: number;
}

export interface LevelDefinition {
  id: number;
  name?: string;
  difficulty: number; // 1..6, matches tier
  parMoves: number;
  timeLimitMs: number | null;
  startGravity: GravityDirection;
  ball: Vec2;
  portal: Vec2;
  objects: LevelObject[];
  tutorial?: TutorialHint[];
  isDailyOnly?: boolean;
  /** A known-good move schedule. Powers the 3-tier hint system and is used by
   * `scripts/simulateLevels.ts` to verify every level is actually solvable. */
  solution: SolutionStep[];
}

// ---- Runtime engine state --------------------------------------------------

export type BallStatus = 'idle' | 'moving' | 'dead' | 'won';

export interface BallState {
  position: Vec2;
  velocity: Vec2;
  status: BallStatus;
  squash: number; // 0 = neutral, animated toward 1 on impacts/gravity switch
  squashAxis: 'x' | 'y';
}

export interface EngineEvent {
  type:
    | 'gravityChanged'
    | 'wallHit'
    | 'died'
    | 'won'
    | 'switchTriggered'
    | 'teleported'
    | 'started';
  payload?: unknown;
  position?: Vec2;
}

export interface EngineSnapshot {
  ball: BallState;
  gravity: GravityDirection;
  elapsedMs: number;
  moveCount: number;
  activeDoors: Record<string, boolean>; // doorId -> locked
  activeLasers: Record<string, boolean>; // laserId -> currently on
  activePlatforms: Record<string, boolean>; // platformId -> currently solid
  status: BallStatus;
}
