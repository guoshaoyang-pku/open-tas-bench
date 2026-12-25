import { abs, approachZero, clampMagnitude, fromPx, sign } from "../math/fixed.mjs";
import { TileFlags, hasAny } from "../core/flags.mjs";
import { Button, axisX, isHeld, isPressed } from "../core/input.mjs";
import { moveActor } from "../collision/resolve.mjs";
import { ACCEL_RUN, ACCEL_WALK, COYOTE_FRAMES, DECEL_RELEASE, DECEL_SKID, ICE_FRICTION_DENOMINATOR, ICE_FRICTION_NUMERATOR, JUMP_BUFFER_FRAMES, MAX_FALL, MAX_RUN, MAX_WALK, RUN_GRACE_FRAMES, jumpTierFor } from "../styles/retro.mjs";
export const IFRAME_DURATION = 158;
export const TIER_HALF_H = [
    fromPx(12),
    fromPx(15)
];
export function createPlayer(x, y, halfW, halfH) {
    return {
        x,
        y,
        vx: 0,
        vy: 0,
        halfW,
        halfH,
        face: 1,
        grounded: false,
        pipeFrames: 0,
        pipePhase: 0,
        pipeArmDir: 0,
        pipeDx: 0,
        pipeDy: 0,
        airborneFrames: 999,
        jumpBufferFrames: 999,
        runGraceFrames: 0,
        jumpRising: false,
        gravityRise: jumpTierFor(0).gravityRise,
        gravityFall: jumpTierFor(0).gravityFall,
        groundFlags: TileFlags.NONE,
        powerTier: 0,
        iFrames: 0,
        justJumped: false
    };
}
export function damagePlayer(p) {
    if (p.iFrames > 0) return false;
    if (p.powerTier > 0) {
        setPowerTier(p, p.powerTier - 1);
        p.iFrames = IFRAME_DURATION;
        return false;
    }
    return true;
}
export function setPowerTier(p, tier) {
    const clamped = Math.max(0, Math.min(TIER_HALF_H.length - 1, tier));
    const feet = p.y + p.halfH;
    p.powerTier = clamped;
    p.halfH = TIER_HALF_H[clamped];
    p.y = feet - p.halfH;
}
function iced(value, onIce) {
    if (!onIce) return value;
    return Math.floor(value * ICE_FRICTION_NUMERATOR / ICE_FRICTION_DENOMINATOR);
}
export function stepPlayer(p, map, input) {
    if (p.iFrames > 0) p.iFrames -= 1;
    p.justJumped = false;
    const dir = axisX(input);
    const runHeld = isHeld(input, Button.B);
    const onIce = hasAny(p.groundFlags, TileFlags.ICE);
    if (runHeld && p.grounded && dir !== 0 && dir === sign(p.vx)) {
        p.runGraceFrames = RUN_GRACE_FRAMES;
    } else if (p.runGraceFrames > 0) {
        p.runGraceFrames -= 1;
    }
    const cap = p.runGraceFrames > 0 || runHeld ? MAX_RUN : MAX_WALK;
    if (dir !== 0) {
        const skidding = sign(p.vx) !== 0 && sign(p.vx) !== dir;
        if (skidding) {
            p.vx = approachZero(p.vx, iced(DECEL_SKID, onIce));
        } else {
            const accel = iced(runHeld ? ACCEL_RUN : ACCEL_WALK, onIce);
            p.vx = p.vx + accel * dir;
        }
        p.face = dir;
    } else if (p.grounded) {
        p.vx = approachZero(p.vx, iced(DECEL_RELEASE, onIce));
    }
    p.vx = clampMagnitude(p.vx, cap);
    if (isPressed(input, Button.A)) p.jumpBufferFrames = 0;
    else if (p.jumpBufferFrames < 999) p.jumpBufferFrames += 1;
    const canCoyote = p.airborneFrames <= COYOTE_FRAMES;
    const bufferedJump = p.jumpBufferFrames <= JUMP_BUFFER_FRAMES;
    if (bufferedJump && (p.grounded || canCoyote)) {
        const tier = jumpTierFor(abs(p.vx));
        p.vy = tier.launch;
        p.gravityRise = tier.gravityRise;
        p.gravityFall = tier.gravityFall;
        p.jumpRising = true;
        p.grounded = false;
        p.airborneFrames = 999;
        p.jumpBufferFrames = 999;
        p.justJumped = true;
    }
    if (p.jumpRising && (!isHeld(input, Button.A) || p.vy >= 0)) {
        p.jumpRising = false;
    }
    const gravity = p.jumpRising ? p.gravityRise : p.gravityFall;
    p.vy = p.vy + gravity;
    if (p.vy > MAX_FALL) p.vy = MAX_FALL;
    const actor = {
        x: p.x,
        y: p.y,
        vx: p.vx,
        vy: p.vy,
        halfW: p.halfW,
        halfH: p.halfH,
        prevBottom: p.y + p.halfH,
        wasGrounded: p.grounded,
        dropThrough: isHeld(input, Button.DOWN)
    };
    const result = moveActor(map, actor);
    p.x = actor.x;
    p.y = actor.y;
    p.vx = actor.vx;
    p.vy = actor.vy;
    const wasGrounded = p.grounded;
    p.grounded = result.grounded;
    p.groundFlags = result.grounded ? result.groundFlags : TileFlags.NONE;
    if (p.grounded) {
        p.airborneFrames = 0;
        p.jumpRising = false;
    } else if (wasGrounded) {
        p.airborneFrames = 1;
    } else if (p.airborneFrames < 999) {
        p.airborneFrames += 1;
    }
    return result;
}
