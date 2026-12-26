import { GRID_SIZE, BOX_SIZE, EMPTY_CELL, DIGITS, INDICES } from './constants.mjs';
export function computeCandidates(board) {
    const map = new Map();
    for (const row of INDICES){
        for (const col of INDICES){
            if (board[row][col] !== EMPTY_CELL) continue;
            const candidates = getCandidatesForCell(board, row, col);
            if (candidates.size > 0) {
                map.set(cellKey(row, col), candidates);
            }
        }
    }
    return map;
}
export function getCandidatesForCell(board, row, col) {
    if (board[row][col] !== EMPTY_CELL) return new Set();
    const used = getUsedDigits(board, row, col);
    return new Set(DIGITS.filter((d)=>!used.has(d)));
}
export function findMostConstrainedCell(board) {
    let minCandidates = GRID_SIZE + 1;
    let best = null;
    for (const row of INDICES){
        for (const col of INDICES){
            if (board[row][col] !== EMPTY_CELL) continue;
            const count = countCandidatesForCell(board, row, col);
            if (count === 0) return {
                row,
                col
            };
            if (count < minCandidates) {
                minCandidates = count;
                best = {
                    row,
                    col
                };
            }
        }
    }
    return best;
}
export function cellKey(row, col) {
    return `${row},${col}`;
}
function getUsedDigits(board, row, col) {
    const used = new Set();
    for(let c = 0; c < GRID_SIZE; c++){
        const v = board[row][c];
        if (v !== EMPTY_CELL) used.add(v);
    }
    for(let r = 0; r < GRID_SIZE; r++){
        const v = board[r][col];
        if (v !== EMPTY_CELL) used.add(v);
    }
    const boxRowStart = Math.floor(row / BOX_SIZE) * BOX_SIZE;
    const boxColStart = Math.floor(col / BOX_SIZE) * BOX_SIZE;
    for(let r = boxRowStart; r < boxRowStart + BOX_SIZE; r++){
        for(let c = boxColStart; c < boxColStart + BOX_SIZE; c++){
            const v = board[r][c];
            if (v !== EMPTY_CELL) used.add(v);
        }
    }
    return used;
}
function countCandidatesForCell(board, row, col) {
    const used = getUsedDigits(board, row, col);
    let count = 0;
    for (const d of DIGITS){
        if (!used.has(d)) count++;
    }
    return count;
}


//# sourceURL=sudoku/candidates.ts