export const vec = (x = 0, y = 0) => ({ x, y });
export const add = (a, b) => vec(a.x + b.x, a.y + b.y);
export const sub = (a, b) => vec(a.x - b.x, a.y - b.y);
export const scale = (a, s) => vec(a.x * s, a.y * s);
export const length = (a) => Math.hypot(a.x, a.y);
export const dot = (a, b) => a.x * b.x + a.y * b.y;
export const normalize = (a) => {
    const len = length(a);
    return len === 0 ? vec() : scale(a, 1 / len);
};
