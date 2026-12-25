import { ONE, raw } from "../math/fixed.mjs";
const pxPerFrame = (px)=>raw(px * ONE);
const eighths = (n)=>raw(n * ONE / 8);
export const MAX_RUN = eighths(20);
export const MAX_WALK = eighths(12);
export const MAX_WATER = pxPerFrame(1);
export const ACCEL_RUN = raw(228);
export const ACCEL_WALK = raw(152);
export const DECEL_RELEASE = raw(208);
export const DECEL_SKID = raw(416);
export const AIR_FRICTION = raw(0);
export const RUN_GRACE_FRAMES = 10;
export const JUMP_TIERS = [
    {
        minSpeed: eighths(14),
        launch: pxPerFrame(-5),
        gravityRise: raw(640),
        gravityFall: raw(2304)
    },
    {
        minSpeed: raw(6400),
        launch: pxPerFrame(-5),
        gravityRise: raw(640),
        gravityFall: raw(2304)
    },
    {
        minSpeed: pxPerFrame(1),
        launch: pxPerFrame(-4),
        gravityRise: raw(480),
        gravityFall: raw(1536)
    },
    {
        minSpeed: raw(2304),
        launch: pxPerFrame(-4),
        gravityRise: raw(512),
        gravityFall: raw(1792)
    },
    {
        minSpeed: raw(0),
        launch: pxPerFrame(-4),
        gravityRise: raw(512),
        gravityFall: raw(1792)
    }
];
export function jumpTierFor(absVx) {
    for (const tier of JUMP_TIERS){
        if (absVx >= tier.minSpeed) return tier;
    }
    return JUMP_TIERS[JUMP_TIERS.length - 1];
}
export const MAX_FALL = pxPerFrame(4);
export const COYOTE_FRAMES = 5;
export const JUMP_BUFFER_FRAMES = 5;
export const ICE_FRICTION_NUMERATOR = 1;
export const ICE_FRICTION_DENOMINATOR = 4;
