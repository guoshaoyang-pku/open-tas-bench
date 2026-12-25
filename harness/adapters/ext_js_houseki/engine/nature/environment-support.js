import { nextNatureUint32 } from "./random.js";
import { NatureOptionsError } from "./validation.js";
export const at = (x, y, width) => y * width + x;
export function deepFreeze(value) {
    if (value && typeof value === "object" && !Object.isFrozen(value)) {
        Object.freeze(value);
        for (const child of Object.values(value))
            deepFreeze(child);
    }
    return value;
}
export function drawBelow(state, bound) {
    const [next, value] = nextNatureUint32(state);
    return [next, value % bound];
}
export function noKeysExcept(value, allowed, label) {
    if (Object.keys(value).some((key) => !allowed.includes(key)))
        throw new NatureOptionsError("invalid-nature-options", `${label} contains an unsupported field`);
}
