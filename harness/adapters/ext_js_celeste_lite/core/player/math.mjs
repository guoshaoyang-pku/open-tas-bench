export const f32 = Math.fround;
const HALF = f32(0.5);
const ZERO = f32(0);
const ONE = f32(1);
const CARDINAL_TOLERANCE = f32(Math.PI / 8);
const UPPER_CARDINAL_TOLERANCE = subFloat(CARDINAL_TOLERANCE, Math.PI / 36);
const DIAGONAL = f32(Math.SQRT1_2);
export function toFloat(value) {
    return f32(value);
}
export function addFloat(a, b) {
    return f32(f32(a) + f32(b));
}
export function subFloat(a, b) {
    return f32(f32(a) - f32(b));
}
export function mulFloat(a, b) {
    return f32(f32(a) * f32(b));
}
export function divFloat(a, b) {
    return f32(f32(a) / f32(b));
}
export function minFloat(a, b) {
    return f32(Math.min(a, b));
}
export function maxFloat(a, b) {
    return f32(Math.max(a, b));
}
export function clampFloat(value, min, max) {
    return maxFloat(min, minFloat(value, max));
}
export function clamp01Float(value) {
    return clampFloat(value, ZERO, ONE);
}
export function stepTimer(timer, dt) {
    return maxFloat(ZERO, subFloat(timer, dt));
}
export function sign(value) {
    if (value > 0) return 1;
    if (value < 0) return -1;
    return 0;
}
export function roundToEvenInt(value) {
    const floor = Math.floor(value);
    const diff = value - floor;
    if (diff < HALF) return floor;
    if (diff > HALF) return floor + 1;
    return floor % 2 === 0 ? floor : floor + 1;
}
export function truncateToInt(value) {
    return value < 0 ? Math.ceil(value) : Math.floor(value);
}
export function lerp(from, to, t) {
    return addFloat(from, mulFloat(subFloat(to, from), t));
}
export function approach(current, target, maxDelta) {
    const value = toFloat(current);
    const goal = toFloat(target);
    return value > goal ? maxFloat(subFloat(value, maxDelta), goal) : minFloat(addFloat(value, maxDelta), goal);
}
export function angleToVector(angle, length = ONE) {
    const radians = toFloat(angle);
    return {
        x: mulFloat(Math.cos(radians), length),
        y: mulFloat(Math.sin(radians), length)
    };
}
export function eightWayNormal(inputX, inputY) {
    if (inputX === 0 && inputY === 0) {
        return {
            x: 0,
            y: 0
        };
    }
    const angle = toFloat(Math.atan2(toFloat(inputY), toFloat(inputX)));
    const tolerance = angle < 0 ? UPPER_CARDINAL_TOLERANCE : CARDINAL_TOLERANCE;
    const magnitude = Math.abs(angle);
    if (magnitude < tolerance) return {
        x: 1,
        y: 0
    };
    if (subFloat(Math.PI, magnitude) < tolerance) return {
        x: -1,
        y: 0
    };
    if (Math.abs(subFloat(magnitude, Math.PI / 2)) < tolerance) return {
        x: 0,
        y: sign(inputY)
    };
    return {
        x: sign(inputX) * DIAGONAL,
        y: sign(inputY) * DIAGONAL
    };
}
export function dashDirection(inputX, inputY, facing) {
    if (inputX === 0 && inputY === 0) {
        return {
            x: facing,
            y: 0
        };
    }
    return eightWayNormal(inputX, inputY);
}
