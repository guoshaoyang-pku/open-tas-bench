import { PLAYER_GEOMETRY, WORLD } from "./constants.mjs";
export function resolveGroundedSpawnPoint(world, roomBounds, authored) {
    const maxSearch = Math.max(roomBounds.h + WORLD.tile, PLAYER_GEOMETRY.hitboxH + WORLD.tile);
    const minY = roomBounds.y + PLAYER_GEOMETRY.hitboxH * 0.5;
    const bottom = roomBounds.y + roomBounds.h;
    let fallback = null;
    for(let delta = 0; delta <= maxSearch; delta++){
        const candidates = delta === 0 ? [
            authored.y
        ] : [
            authored.y + delta,
            authored.y - delta
        ];
        for (const y of candidates){
            if (y < minY || y >= bottom) continue;
            const candidate = {
                x: authored.x,
                y
            };
            if (!spawnFits(world, candidate)) {
                continue;
            }
            if (isGroundedSpawn(world, candidate)) {
                return candidate;
            }
            fallback ??= candidate;
        }
    }
    return fallback ?? authored;
}
function isGroundedSpawn(world, point) {
    const bounds = spawnBounds(point);
    return world.probeGround(bounds.x, bounds.y, bounds.w, bounds.h).onGround;
}
function spawnFits(world, point) {
    const bounds = spawnBounds(point);
    return !world.collideSolidAt(bounds.x, bounds.y, bounds.w, bounds.h) && !world.collidesWithSpikeAt(bounds.x, bounds.y, bounds.w, bounds.h, 0, 0);
}
function spawnBounds(point) {
    return {
        x: point.x - PLAYER_GEOMETRY.hitboxW * 0.5,
        y: point.y - PLAYER_GEOMETRY.hitboxH,
        w: PLAYER_GEOMETRY.hitboxW,
        h: PLAYER_GEOMETRY.hitboxH
    };
}
