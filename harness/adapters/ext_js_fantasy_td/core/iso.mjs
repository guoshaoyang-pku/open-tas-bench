import { COLS, ISO_HH, ISO_HW, ISO_X0, ISO_Y0, PATH_WAYPOINTS, ROWS } from "./config.mjs";
export function gridToPixel(col, row) {
    return [
        ISO_X0 + (col - row) * ISO_HW,
        ISO_Y0 + (col + row) * ISO_HH
    ];
}
export function pixelToGrid(px, py) {
    const dx = (px - ISO_X0) / ISO_HW;
    const dy = (py - ISO_Y0) / ISO_HH;
    const col = pyRound((dx + dy) / 2);
    const row = pyRound((dy - dx) / 2);
    if (col >= 0 && col < COLS && row >= 0 && row < ROWS) return [
        col,
        row
    ];
    return [
        -1,
        -1
    ];
}
export function pyRound(v) {
    const f = Math.floor(v);
    const d = v - f;
    if (d > 0.5) return f + 1;
    if (d < 0.5) return f;
    return f % 2 === 0 ? f : f + 1;
}
export const inGrid = (c, r)=>c >= 0 && c < COLS && r >= 0 && r < ROWS;
export const cellKey = (c, r)=>c * 100 + r;
const GX = 0.625;
export function groundDist(dx, dy) {
    return Math.sqrt(GX * dx * dx + 4 * GX * dy * dy);
}
export function rangeEllipse(r) {
    return [
        r / Math.sqrt(GX),
        r / Math.sqrt(4 * GX)
    ];
}
export function computePathCells(waypoints) {
    const cells = new Set();
    for(let i = 0; i < waypoints.length - 1; i++){
        const [c1, r1] = waypoints[i];
        const [c2, r2] = waypoints[i + 1];
        if (c1 === c2) {
            for(let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++)if (inGrid(c1, r)) cells.add(cellKey(c1, r));
        } else {
            for(let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++)if (inGrid(c, r1)) cells.add(cellKey(c, r1));
        }
    }
    return cells;
}
export const PATH_CELLS = computePathCells(PATH_WAYPOINTS);
export const isPath = (c, r)=>PATH_CELLS.has(cellKey(c, r));
export const PATH_PX = PATH_WAYPOINTS.map(([c, r])=>gridToPixel(c, r));
export const PATH_LEN_AT = (()=>{
    const out = [
        0
    ];
    for(let i = 1; i < PATH_PX.length; i++)out.push(out[i - 1] + Math.hypot(PATH_PX[i][0] - PATH_PX[i - 1][0], PATH_PX[i][1] - PATH_PX[i - 1][1]));
    return out;
})();
export const PATH_LEN = PATH_LEN_AT[PATH_LEN_AT.length - 1];
export function gatePosts() {
    const n = PATH_WAYPOINTS.length;
    const [ac, ar] = PATH_WAYPOINTS[n - 2];
    const [bc, br] = PATH_WAYPOINTS[n - 1];
    const dc = Math.sign(bc - ac);
    const dr = Math.sign(br - ar);
    const ec = bc - dc * 0.5;
    const er = br - dr * 0.5;
    const [x, y] = gridToPixel(ec, er);
    const k = 0.55;
    const a = gridToPixel(ec - dr * k, er + dc * k);
    const b = gridToPixel(ec + dr * k, er - dc * k);
    const posts = a[1] <= b[1] ? [
        a,
        b
    ] : [
        b,
        a
    ];
    return {
        x,
        y,
        posts
    };
}
