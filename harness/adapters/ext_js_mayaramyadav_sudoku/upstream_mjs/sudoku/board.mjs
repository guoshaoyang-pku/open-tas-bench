import { GRID_SIZE, EMPTY_CELL, INDICES, BOX_SIZE } from './constants.mjs';
export function createEmptyBoard() {
    return Array.from({
        length: GRID_SIZE
    }, ()=>Array(GRID_SIZE).fill(EMPTY_CELL));
}
export function cloneBoard(board) {
    return board.map((row)=>[
            ...row
        ]);
}
export function flatArrayToBoard(flat) {
    const board = createEmptyBoard();
    for(let i = 0; i < GRID_SIZE * GRID_SIZE; i++){
        board[Math.floor(i / GRID_SIZE)][i % GRID_SIZE] = flat[i];
    }
    return board;
}
export function boardToFlatArray(board) {
    return board.flat();
}
export function getRow(board, row) {
    return [
        ...board[row] ?? []
    ];
}
export function getCol(board, col) {
    return board.map((row)=>row[col] ?? EMPTY_CELL);
}
export function getBox(board, row, col) {
    const boxRowStart = Math.floor(row / BOX_SIZE) * BOX_SIZE;
    const boxColStart = Math.floor(col / BOX_SIZE) * BOX_SIZE;
    const values = [];
    for(let r = boxRowStart; r < boxRowStart + BOX_SIZE; r++){
        for(let c = boxColStart; c < boxColStart + BOX_SIZE; c++){
            values.push(board[r]?.[c] ?? EMPTY_CELL);
        }
    }
    return values;
}
export function setCellValue(board, row, col, value) {
    const next = board.map((r, i)=>i === row ? [
            ...r
        ] : r);
    next[row][col] = value;
    return next;
}
export function isBoardComplete(board) {
    return board.every((row)=>row.every((cell)=>cell !== EMPTY_CELL));
}
export function isBoardEmpty(board) {
    return board.every((row)=>row.every((cell)=>cell === EMPTY_CELL));
}
export function findEmptyCells(board) {
    const empties = [];
    for (const row of INDICES){
        for (const col of INDICES){
            if (board[row][col] === EMPTY_CELL) {
                empties.push({
                    row,
                    col
                });
            }
        }
    }
    return empties;
}
export function boardsEqual(a, b) {
    return INDICES.every((row)=>INDICES.every((col)=>a[row][col] === b[row][col]));
}


//# sourceURL=sudoku/board.ts