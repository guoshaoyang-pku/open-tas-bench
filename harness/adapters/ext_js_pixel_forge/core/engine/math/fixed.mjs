export const ONE = 4096;
export const TILE_PX = 16;
export const TILE = TILE_PX * ONE;
const MAX_MAGNITUDE = 1073741824;
export function fromPx(px) {
    return Math.floor(px * ONE);
}
export function fromTiles(tiles) {
    return Math.floor(tiles * TILE);
}
export function raw(units) {
    return units;
}
export function toPx(v) {
    return Math.floor(v / ONE);
}
export function toPxFloat(v) {
    return v / ONE;
}
export function toTile(v) {
    return Math.floor(v / TILE);
}
function truncDiv(numerator, denominator) {
    const q = Math.trunc(numerator / denominator);
    return q === 0 ? 0 : q;
}
export function mul(a, b) {
    return truncDiv(a * b, ONE);
}
export function div(a, b) {
    return truncDiv(a * ONE, b);
}
export function mulInt(a, n) {
    const p = a * n;
    return p === 0 ? 0 : p;
}
export function divInt(a, n) {
    return truncDiv(a, n);
}
export function abs(v) {
    return v < 0 ? -v : v;
}
export function sign(v) {
    return v < 0 ? -1 : v > 0 ? 1 : 0;
}
export function clampMagnitude(v, limit) {
    if (v > limit) return limit;
    if (v < -limit) return limit === 0 ? 0 : -limit;
    return v;
}
export function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}
export function approachZero(v, amount) {
    if (v > 0) return v - amount > 0 ? v - amount : 0;
    if (v < 0) return v + amount < 0 ? v + amount : 0;
    return 0;
}
export function approach(v, target, amount) {
    if (v < target) return v + amount > target ? target : v + amount;
    if (v > target) return v - amount < target ? target : v - amount;
    return v;
}
export function lerp(a, b, t) {
    return a + truncDiv((b - a) * t, ONE);
}
export function assertFixed(v, label = "value") {
    if (!Number.isInteger(v)) {
        throw new Error(`${label} must be an integer Fixed, got ${v}`);
    }
    if (v > MAX_MAGNITUDE || v < -MAX_MAGNITUDE) {
        throw new Error(`${label} out of Fixed range: ${v} (limit +/-${MAX_MAGNITUDE})`);
    }
}
