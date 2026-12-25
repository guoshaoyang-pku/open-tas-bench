export const TILE_EMPTY = 0;
export const TILE_SOLID = 1;
export const TILE_JUMP_THROUGH = 2;
export function gridIndex(grid, col, row) {
    return row * grid.cols + col;
}
export function solidAt(grid, col, row) {
    if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return false;
    return grid.data[gridIndex(grid, col, row)] === TILE_SOLID;
}
export function tileAt(grid, col, row) {
    if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return TILE_EMPTY;
    return grid.data[gridIndex(grid, col, row)];
}
export function isJumpThroughTile(tile) {
    return tile === TILE_JUMP_THROUGH;
}
