import { ONE, TILE, fromPx } from "../math/fixed.mjs";
import { TileFlags, hasAny } from "../core/flags.mjs";
import { Tilemap } from "./tilemap.mjs";
import { Shape, isSlope, slopeSurfaceY } from "./tileShapes.mjs";
export const SLOPE_SNAP_UP = fromPx(8);
export const SLOPE_SNAP_DOWN = fromPx(8);
const NO_SURFACE = 0x3fffffff;
export function overlapsSolid(map, x, y, halfW, halfH) {
    const tx0 = Tilemap.tileX(x - halfW);
    const tx1 = Tilemap.tileXExclusive(x + halfW);
    const ty0 = Tilemap.tileY(y - halfH);
    const ty1 = Tilemap.tileYExclusive(y + halfH);
    for(let ty = ty0; ty <= ty1; ty++){
        for(let tx = tx0; tx <= tx1; tx++){
            if (map.isSolid(tx, ty) && !isSlope(map.shapeAt(tx, ty))) return true;
        }
    }
    return false;
}
export function floorSurfaceUnder(map, x, bottom, halfW, prevBottom, maxDrop, dropThrough = false) {
    const left = x - halfW;
    const right = x + halfW;
    const tx0 = Tilemap.tileX(left);
    const tx1 = Tilemap.tileXExclusive(right);
    const ty0 = Tilemap.tileY(bottom);
    const ty1 = Tilemap.tileY(bottom + maxDrop);
    let best = NO_SURFACE;
    let bestFlags = TileFlags.NONE;
    let bestSlope = false;
    for(let tx = tx0; tx <= tx1; tx++){
        const colLeft = Tilemap.tileLeft(tx);
        const colRight = colLeft + TILE;
        const spanLeft = left > colLeft ? left : colLeft;
        const spanRight = right < colRight ? right : colRight;
        for(let ty = ty0; ty <= ty1; ty++){
            const flags = map.flagsAt(tx, ty);
            const shape = map.shapeAt(tx, ty);
            const tileTop = Tilemap.tileTop(ty);
            let surface = NO_SURFACE;
            let isSlopeSurface = false;
            if (hasAny(flags, TileFlags.SOLID)) {
                if (isSlope(shape)) {
                    const a = slopeSurfaceY(shape, tileTop, spanLeft - colLeft);
                    const b = slopeSurfaceY(shape, tileTop, spanRight - colLeft);
                    surface = a < b ? a : b;
                    isSlopeSurface = true;
                } else {
                    surface = tileTop;
                }
            } else if (hasAny(flags, TileFlags.ONE_WAY) && !dropThrough) {
                if (prevBottom <= tileTop) surface = tileTop;
            }
            if (surface !== NO_SURFACE && surface < best) {
                best = surface;
                bestFlags = flags;
                bestSlope = isSlopeSurface;
            }
        }
    }
    return {
        y: best,
        flags: bestFlags,
        slope: bestSlope
    };
}
function resolveX(map, a, dx, out) {
    if (dx === 0) return;
    a.x = a.x + dx;
    const ty0 = Tilemap.tileY(a.y - a.halfH);
    const ty1 = Tilemap.tileYExclusive(a.y + a.halfH);
    if (dx > 0) {
        const tx = Tilemap.tileXExclusive(a.x + a.halfW);
        for(let ty = ty0; ty <= ty1; ty++){
            if (map.isSolid(tx, ty) && !isSlope(map.shapeAt(tx, ty))) {
                a.x = Tilemap.tileLeft(tx) - a.halfW;
                a.vx = 0;
                out.hitWallRight = true;
                return;
            }
        }
    } else {
        const tx = Tilemap.tileX(a.x - a.halfW);
        for(let ty = ty0; ty <= ty1; ty++){
            if (map.isSolid(tx, ty) && !isSlope(map.shapeAt(tx, ty))) {
                a.x = Tilemap.tileLeft(tx) + TILE + a.halfW;
                a.vx = 0;
                out.hitWallLeft = true;
                return;
            }
        }
    }
}
function resolveY(map, a, dy, out) {
    a.y = a.y + dy;
    if (dy < 0) {
        const ty = Tilemap.tileY(a.y - a.halfH);
        const tx0 = Tilemap.tileX(a.x - a.halfW);
        const tx1 = Tilemap.tileXExclusive(a.x + a.halfW);
        for(let tx = tx0; tx <= tx1; tx++){
            if (map.isSolid(tx, ty) && !isSlope(map.shapeAt(tx, ty))) {
                a.y = Tilemap.tileTop(ty) + TILE + a.halfH;
                a.vy = 0;
                out.hitCeiling = true;
                return;
            }
        }
        return;
    }
    const bottom = a.y + a.halfH;
    const reach = dy + SLOPE_SNAP_DOWN;
    const found = floorSurfaceUnder(map, a.x, bottom, a.halfW, a.prevBottom, reach, a.dropThrough);
    if (found.y === NO_SURFACE) return;
    const reached = bottom >= found.y;
    const clingsToGround = (a.wasGrounded ?? false) && found.y - bottom <= SLOPE_SNAP_DOWN;
    if (!reached && !clingsToGround) return;
    commitFloor(map, a, found, out);
}
function commitFloor(map, a, found, out) {
    const candidateY = found.y - a.halfH;
    if (candidateY < a.y && overlapsSolid(map, a.x, candidateY, a.halfW, a.halfH)) {
        a.vx = 0;
        return;
    }
    a.y = candidateY;
    a.vy = 0;
    out.grounded = true;
    out.groundFlags = found.flags;
    out.onSlope = found.slope;
}
function snapUpSlope(map, a, out) {
    if (a.vy < 0) return;
    const bottom = a.y + a.halfH;
    const found = floorSurfaceUnder(map, a.x, bottom - SLOPE_SNAP_UP, a.halfW, a.prevBottom, SLOPE_SNAP_UP, a.dropThrough);
    if (found.y === NO_SURFACE || !found.slope) return;
    if (found.y >= bottom) return;
    commitFloor(map, a, found, out);
}
export function depenetrateX(map, x, y, halfW, halfH) {
    const ty0 = Tilemap.tileY(y - halfH);
    const ty1 = Tilemap.tileYExclusive(y + halfH);
    const tx0 = Tilemap.tileX(x - halfW);
    const tx1 = Tilemap.tileXExclusive(x + halfW);
    for(let tx = tx0; tx <= tx1; tx++){
        for(let ty = ty0; ty <= ty1; ty++){
            if (!map.isSolid(tx, ty) || isSlope(map.shapeAt(tx, ty))) continue;
            const tileLeft = Tilemap.tileLeft(tx);
            const tileRight = tileLeft + TILE;
            const pushRight = tileRight + halfW - x;
            const pushLeft = x - (tileLeft - halfW);
            return pushRight < pushLeft ? x + pushRight : x - pushLeft;
        }
    }
    return x;
}
export function moveActor(map, a) {
    const out = {
        grounded: false,
        hitCeiling: false,
        hitWallLeft: false,
        hitWallRight: false,
        onSlope: false,
        groundFlags: TileFlags.NONE
    };
    const maxComponent = Math.max(Math.abs(a.vx), Math.abs(a.vy));
    const stepLimit = TILE - ONE;
    const steps = Math.max(1, Math.ceil(maxComponent / stepLimit));
    let remainingX = a.vx;
    let remainingY = a.vy;
    for(let i = 0; i < steps; i++){
        const stepsLeft = steps - i;
        const dx = Math.trunc(remainingX / stepsLeft);
        const dy = Math.trunc(remainingY / stepsLeft);
        remainingX = remainingX - dx;
        remainingY = remainingY - dy;
        resolveX(map, a, dx, out);
        if (a.vx === 0) remainingX = 0;
        resolveY(map, a, dy, out);
        if (a.vy === 0) remainingY = 0;
        snapUpSlope(map, a, out);
    }
    return out;
}
export { NO_SURFACE, Shape };
