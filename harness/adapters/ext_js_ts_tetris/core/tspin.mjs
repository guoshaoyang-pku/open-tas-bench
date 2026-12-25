import { COLS, TOTAL_ROWS } from './types.mjs';
const CORNERS = [
    [
        -1,
        1
    ],
    [
        1,
        1
    ],
    [
        -1,
        -1
    ],
    [
        1,
        -1
    ]
];
const FRONT_CORNERS = {
    0: [
        '-1,1',
        '1,1'
    ],
    1: [
        '1,1',
        '1,-1'
    ],
    2: [
        '-1,-1',
        '1,-1'
    ],
    3: [
        '-1,1',
        '-1,-1'
    ]
};
function occupied(grid, x, y) {
    if (x < 0 || x >= COLS || y < 0) return true;
    if (y >= TOTAL_ROWS) return false;
    const value = grid[y]?.[x];
    return value !== undefined && value !== 0;
}
export function classifyTSpin(ctx) {
    if (ctx.kind !== 'T' || !ctx.lastActionWasRotation) return 'none';
    let occupiedCount = 0;
    let frontCount = 0;
    const front = FRONT_CORNERS[ctx.rotation];
    for (const [dx, dy] of CORNERS){
        if (!occupied(ctx.grid, ctx.x + dx, ctx.y + dy)) continue;
        occupiedCount++;
        if (front.includes(dx + ',' + dy)) frontCount++;
    }
    if (occupiedCount < 3) return 'none';
    if (frontCount === 2) return 'full';
    return ctx.lastKickIndex === 4 ? 'full' : 'mini';
}


//# sourceURL=tspin.ts