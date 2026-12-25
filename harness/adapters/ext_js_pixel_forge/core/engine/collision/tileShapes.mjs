import { ONE, TILE, TILE_PX, lerp } from "../math/fixed.mjs";
export const Shape = {
    EMPTY: 0,
    FULL: 1,
    SLOPE_STEEP_R: 2,
    SLOPE_STEEP_L: 3,
    SLOPE_GENTLE_R_LO: 4,
    SLOPE_GENTLE_R_HI: 5,
    SLOPE_GENTLE_L_HI: 6,
    SLOPE_GENTLE_L_LO: 7
};
export const SHAPE_COUNT = 8;
const SLOPE_LEFT_PX = [
    0,
    0,
    0,
    TILE_PX,
    0,
    TILE_PX / 2,
    TILE_PX,
    TILE_PX / 2
];
const SLOPE_RIGHT_PX = [
    0,
    0,
    TILE_PX,
    0,
    TILE_PX / 2,
    TILE_PX,
    TILE_PX / 2,
    0
];
export function isSlope(shape) {
    return shape >= Shape.SLOPE_STEEP_R;
}
export function isFull(shape) {
    return shape === Shape.FULL;
}
export function isOccupied(shape) {
    return shape !== Shape.EMPTY;
}
export function slopeHeightAt(shape, localX) {
    const clamped = localX < 0 ? 0 : localX > TILE ? TILE : localX;
    const left = SLOPE_LEFT_PX[shape] * ONE;
    const right = SLOPE_RIGHT_PX[shape] * ONE;
    const t = Math.floor(clamped * ONE / TILE);
    return lerp(left, right, t);
}
export function slopeSurfaceY(shape, tileTop, localX) {
    const bottom = tileTop + TILE;
    return bottom - slopeHeightAt(shape, localX);
}
