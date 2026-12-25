/**
 * Geometric primitives for Space Cadet Pinball physics.
 * Ref: plan.md §Physics Engine Design §Algoritmo de Colisao
 */
export function vec2(x, y) {
    return { x, y };
}
export function add(a, b) {
    return { x: a.x + b.x, y: a.y + b.y };
}
export function sub(a, b) {
    return { x: a.x - b.x, y: a.y - b.y };
}
export function scale(v, s) {
    return { x: v.x * s, y: v.y * s };
}
export function dot(a, b) {
    return a.x * b.x + a.y * b.y;
}
/** 2D "cross product" scalar: a.x*b.y - a.y*b.x */
export function cross(a, b) {
    return a.x * b.y - a.y * b.x;
}
export function lengthSq(v) {
    return v.x * v.x + v.y * v.y;
}
export function length(v) {
    return Math.sqrt(lengthSq(v));
}
export function normalize(v) {
    const len = length(v);
    if (len < 1e-10)
        return { x: 0, y: 0 };
    return { x: v.x / len, y: v.y / len };
}
export function negate(v) {
    return { x: -v.x, y: -v.y };
}
export function lerpVec2(a, b, t) {
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}
/**
 * Returns the closest point on segment [start, end] to `point`.
 * The result is clamped to the segment (not the infinite line).
 */
export function closestPointOnSegment(point, seg) {
    const ab = sub(seg.end, seg.start);
    const ap = sub(point, seg.start);
    const abLenSq = lengthSq(ab);
    if (abLenSq < 1e-10) {
        // Degenerate segment (start == end)
        return { ...seg.start };
    }
    const t = Math.max(0, Math.min(1, dot(ap, ab) / abLenSq));
    return add(seg.start, scale(ab, t));
}
export function polygonToSegments(poly) {
    const segs = [];
    for (let i = 0; i < poly.vertices.length; i++) {
        segs.push({
            start: poly.vertices[i],
            end: poly.vertices[(i + 1) % poly.vertices.length],
        });
    }
    return segs;
}
//# sourceMappingURL=shapes.js.map