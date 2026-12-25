import { vec } from "./vec.js";
export function createBody(x, y, radius, opts = {}) {
    return {
        pos: vec(x, y),
        vel: vec(),
        radius,
        invMass: opts.static ? 0 : 1 / (radius * radius),
        bounciness: opts.bounciness ?? 0.6,
    };
}
