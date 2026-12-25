export const TileFlags = {
    NONE: 0,
    SOLID: 1 << 0,
    ONE_WAY: 1 << 1,
    ICE: 1 << 2,
    HAZARD: 1 << 3,
    LETHAL: 1 << 4,
    BREAKABLE: 1 << 5,
    CLIMB: 1 << 6,
    WATER: 1 << 7,
    SCROLL_STOP: 1 << 8
};
export const EntityFlags = {
    NONE: 0,
    ACTIVE: 1 << 0,
    GROUNDED: 1 << 1,
    GRAVITY: 1 << 2,
    TILE_COLLIDE: 1 << 3,
    MOVING_SOLID: 1 << 4,
    IN_WATER: 1 << 5,
    DOOMED: 1 << 6,
    PERSISTENT: 1 << 7,
    FACE_LEFT: 1 << 8
};
export function combine(...masks) {
    let word = 0;
    for (const m of masks)word |= m;
    return word;
}
export function hasAll(word, mask) {
    return (word & mask) === mask;
}
export function hasAny(word, mask) {
    return (word & mask) !== 0;
}
export function withFlags(word, mask) {
    return word | mask;
}
export function withoutFlags(word, mask) {
    return word & ~mask;
}
export function setFlags(word, mask, on) {
    return on ? word | mask : word & ~mask;
}
