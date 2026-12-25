// World-space coordinate system for level design. Levels are authored in this
// resolution-independent space and mapped to device pixels at render time —
// see `game/engine/Camera.ts`.
export const WORLD_WIDTH = 1000;
export const WORLD_HEIGHT = 1800;
export const WORLD_ASPECT = WORLD_WIDTH / WORLD_HEIGHT;

export const BALL_RADIUS = 26;
export const PORTAL_RADIUS = 42;

export const GRAVITY_BUTTON_SIZE = 64;
export const GRAVITY_BUTTON_GAP = 12;
