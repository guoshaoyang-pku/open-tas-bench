export const GRID_SIZE = 9;
export const BOX_SIZE = 3;
export const CELL_COUNT = GRID_SIZE * GRID_SIZE;
export const DIGITS = [
    1,
    2,
    3,
    4,
    5,
    6,
    7,
    8,
    9
];
export const EMPTY_CELL = 0;
export const INDICES = [
    0,
    1,
    2,
    3,
    4,
    5,
    6,
    7,
    8
];
export const BOX_ORIGINS = INDICES.slice(0, BOX_SIZE).map((boxRow)=>INDICES.slice(0, BOX_SIZE).map((boxCol)=>({
            row: boxRow * BOX_SIZE,
            col: boxCol * BOX_SIZE
        })));
export function getBoxIndex(row, col) {
    return Math.floor(row / BOX_SIZE) * BOX_SIZE + Math.floor(col / BOX_SIZE);
}
export function getBoxOrigin(row, col) {
    return {
        row: Math.floor(row / BOX_SIZE) * BOX_SIZE,
        col: Math.floor(col / BOX_SIZE) * BOX_SIZE
    };
}


//# sourceURL=sudoku/constants.ts