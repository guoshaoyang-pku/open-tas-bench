import { fromPx, raw } from "../math/fixed.mjs";
import { EntityFlags, combine } from "../core/flags.mjs";
const ENEMY_WALK = raw(2048);
const SHELL_SPEED = fromPx(3);
export const ENTITY_DEFS = [
    {
        partId: 100,
        halfW: fromPx(5),
        halfH: fromPx(5),
        behavior: "static",
        speed: 0,
        gravity: false,
        onStomp: "reject",
        onTouch: "collect",
        collect: "coin",
        points: 100,
        color: "#ffd166"
    },
    {
        partId: 101,
        halfW: fromPx(7),
        halfH: fromPx(7),
        behavior: "static",
        speed: 0,
        gravity: true,
        onStomp: "reject",
        onTouch: "collect",
        collect: "grow",
        points: 1000,
        color: "#e05c4a"
    },
    {
        partId: 102,
        halfW: fromPx(7),
        halfH: fromPx(7),
        behavior: "static",
        speed: 0,
        gravity: true,
        onStomp: "reject",
        onTouch: "collect",
        collect: "life",
        points: 0,
        color: "#4fa35c"
    },
    {
        partId: 110,
        halfW: fromPx(7),
        halfH: fromPx(7),
        behavior: "walk",
        speed: ENEMY_WALK,
        gravity: true,
        onStomp: "defeat",
        onTouch: "hurt",
        points: 100,
        color: "#b1653a"
    },
    {
        partId: 111,
        halfW: fromPx(7),
        halfH: fromPx(8),
        behavior: "walkCareful",
        speed: ENEMY_WALK,
        gravity: true,
        onStomp: "toShell",
        onTouch: "hurt",
        points: 100,
        color: "#4fa35c"
    }
];
const BY_PART = new Map(ENTITY_DEFS.map((d)=>[
        d.partId,
        d
    ]));
export function entityDefFor(partId) {
    return BY_PART.get(partId);
}
export const SHELL_PART = 900;
export const SHELL_DEF = {
    partId: SHELL_PART,
    halfW: fromPx(7),
    halfH: fromPx(6),
    behavior: "shell",
    speed: SHELL_SPEED,
    gravity: true,
    onStomp: "defeat",
    onTouch: "hurt",
    points: 200,
    color: "#3d7d47"
};
export function anyDefFor(partId) {
    return partId === SHELL_PART ? SHELL_DEF : BY_PART.get(partId);
}
export function flagsFor(def) {
    return combine(EntityFlags.TILE_COLLIDE, def.gravity ? EntityFlags.GRAVITY : EntityFlags.NONE);
}
export const EntityState = {
    ACTIVE: 0,
    DORMANT: 1,
    DYING: 2
};
export const DEATH_FRAMES = 24;
