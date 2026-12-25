export const PLAYER_INTRO_TIMING = {
    startDuration: 0.46,
    respawnDuration: 0.6,
    respawnClampPad: 40
};
export const PLAYER_RESPAWN_VISUALS = {
    useSourceLerp: false
};
export function introDuration(type) {
    switch(type){
        case "start":
            return PLAYER_INTRO_TIMING.startDuration;
        case "respawn":
            return PLAYER_INTRO_TIMING.respawnDuration;
    }
}
export function isActivePlayerIntroType(type) {
    return type !== "none";
}
export function isActivePlayerIntroSpec(spec) {
    return isActivePlayerIntroType(spec.type);
}
export function clampRespawnSource(x, y, bounds) {
    const pad = PLAYER_INTRO_TIMING.respawnClampPad;
    return {
        x: clamp(x, bounds.left + pad, bounds.right - pad),
        y: clamp(y, bounds.top + pad, bounds.bottom - pad)
    };
}
export function samplePlayerIntroState(type, progress, currentCenterX, currentCenterY, sourceX, sourceY) {
    const t = clamp01(progress);
    const eased = cubicOut(t);
    if (type === "start") {
        return {
            type,
            progress: t,
            ease: 1 - eased,
            offsetX: 0,
            offsetY: 0
        };
    }
    const fromOffsetX = PLAYER_RESPAWN_VISUALS.useSourceLerp ? (sourceX ?? currentCenterX) - currentCenterX : 0;
    const fromOffsetY = PLAYER_RESPAWN_VISUALS.useSourceLerp ? (sourceY ?? currentCenterY) - currentCenterY : 0;
    return {
        type,
        progress: t,
        ease: 1 - eased,
        offsetX: lerp(fromOffsetX, 0, eased),
        offsetY: lerp(fromOffsetY, 0, eased)
    };
}
function clamp(value, min, max) {
    if (min > max) {
        return (min + max) * 0.5;
    }
    return Math.min(Math.max(value, min), max);
}
function clamp01(value) {
    return clamp(value, 0, 1);
}
function cubicOut(value) {
    const inv = 1 - value;
    return 1 - inv * inv * inv;
}
function lerp(a, b, t) {
    return a + (b - a) * t;
}
