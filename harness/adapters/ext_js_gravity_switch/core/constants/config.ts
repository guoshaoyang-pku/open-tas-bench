export const SAVE_VERSION = 1;

export const STORAGE_KEYS = {
  save: '@gravity_switch/save_v1',
} as const;

// All physics values are in world units / second (or /second^2). The engine
// integrates with a fixed timestep so behavior is identical at 30fps, 60fps
// and 120fps devices.
export const PHYSICS = {
  fixedTimestepMs: 1000 / 120,
  maxSubStepsPerFrame: 8,
  gravityAcceleration: 2600, // world units / s^2
  maxVelocity: 1450, // world units / s
  linearDrag: 0.55, // fraction of velocity removed per second, perpendicular axis
  restitution: 0.32, // bounce energy retained on wall collision
  wallFriction: 0.72,
  stopThreshold: 0.4,
  portalPullRadius: 170,
  portalPullStrength: 1800,
  portalCaptureRadius: 60,
} as const;

export const ECONOMY = {
  coinsPerStar: 10,
  coinsLevelComplete: 15,
  coinsPerfectBonus: 25,
  dailyChallengeCoins: 50,
  streakBonusPerDay: 5,
  hintCost: [0, 25, 50, 100] as const, // index = hint level
} as const;

export const STAR_THRESHOLDS = {
  // Multipliers against a level's `parMoves`. moves <= par*3StarMul -> 3 stars.
  threeStarMultiplier: 1.0,
  twoStarMultiplier: 1.6,
} as const;

export const DAILY_CHALLENGE = {
  maxAttemptsPerDay: 3,
} as const;

export const RESTART_TRANSITION_MS = 220;
