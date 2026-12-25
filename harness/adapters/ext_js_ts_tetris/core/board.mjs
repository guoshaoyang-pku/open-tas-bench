import { COLS, TOTAL_ROWS } from './types.mjs';
import { rotationCells } from './pieces.mjs';
export function createGrid() {
    const grid = [];
    for(let r = 0; r < TOTAL_ROWS; r++){
        grid.push(new Array(COLS).fill(0));
    }
    return grid;
}
export function cloneGrid(grid) {
    return grid.map((row)=>[
            ...row
        ]);
}
export function collides(grid, cells) {
    for (const c of cells){
        if (c.x < 0 || c.x >= COLS) return true;
        if (c.y < 0) return true;
        if (c.y >= TOTAL_ROWS) return true;
        const row = grid[c.y];
        if (row === undefined) return true;
        if (row[c.x] !== 0 && row[c.x] !== undefined) return true;
    }
    return false;
}
export function collidesAt(grid, kind, rotation, px, py) {
    const cells = rotationCells(kind, rotation);
    for(let i = 0; i < cells.length; i++){
        const c = cells[i];
        if (!c) continue;
        const x = px + c.x;
        const y = py + c.y;
        if (x < 0 || x >= COLS) return true;
        if (y < 0) return true;
        if (y >= TOTAL_ROWS) return true;
        const row = grid[y];
        if (row === undefined) return true;
        if (row[x] !== 0 && row[x] !== undefined) return true;
    }
    return false;
}
export function mergePiece(grid, cells, kind) {
    for (const c of cells){
        if (c.y >= 0 && c.y < TOTAL_ROWS && c.x >= 0 && c.x < COLS) {
            const row = grid[c.y];
            if (row !== undefined) row[c.x] = kind;
        }
    }
}
export function clearFullRows(grid) {
    const cleared = [];
    for(let r = 0; r < grid.length; r++){
        const row = grid[r];
        if (row !== undefined && row.every((v)=>v !== 0)) cleared.push(r);
    }
    cleared.sort((a, b)=>b - a);
    for (const r of cleared){
        grid.splice(r, 1);
        grid.push(new Array(COLS).fill(0));
    }
    return cleared.sort((a, b)=>a - b);
}
export function stackHeight(grid) {
    for(let r = grid.length - 1; r >= 0; r--){
        const row = grid[r];
        if (row === undefined) continue;
        for(let c = 0; c < row.length; c++){
            if (row[c] !== 0) return r;
        }
    }
    return -1;
}


//# sourceURL=board.ts