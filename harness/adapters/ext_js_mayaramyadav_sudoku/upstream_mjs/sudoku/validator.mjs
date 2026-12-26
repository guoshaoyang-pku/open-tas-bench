import { GRID_SIZE, BOX_SIZE, EMPTY_CELL, INDICES } from './constants.mjs';
export function validateBoard(board) {
    const conflictSet = new Set();
    const conflicts = [];
    const addConflict = (row, col, reason)=>{
        const key = `${row},${col}`;
        if (!conflictSet.has(key)) {
            conflictSet.add(key);
            conflicts.push({
                row,
                col,
                reason
            });
        }
    };
    for (const row of INDICES){
        checkGroup(board, INDICES.map((col)=>({
                row,
                col
            })), (row, col, value)=>addConflict(row, col, `Duplicate ${value} in row ${row + 1}`));
    }
    for (const col of INDICES){
        checkGroup(board, INDICES.map((row)=>({
                row,
                col
            })), (row, col, value)=>addConflict(row, col, `Duplicate ${value} in column ${col + 1}`));
    }
    for(let boxRow = 0; boxRow < BOX_SIZE; boxRow++){
        for(let boxCol = 0; boxCol < BOX_SIZE; boxCol++){
            const cells = [];
            for(let r = 0; r < BOX_SIZE; r++){
                for(let c = 0; c < BOX_SIZE; c++){
                    cells.push({
                        row: boxRow * BOX_SIZE + r,
                        col: boxCol * BOX_SIZE + c
                    });
                }
            }
            const boxNum = boxRow * BOX_SIZE + boxCol + 1;
            checkGroup(board, cells, (row, col, value)=>addConflict(row, col, `Duplicate ${value} in box ${boxNum}`));
        }
    }
    return {
        valid: conflicts.length === 0,
        conflicts
    };
}
export function isValidPlacement(board, row, col, value) {
    for(let c = 0; c < GRID_SIZE; c++){
        if (board[row][c] === value) return false;
    }
    for(let r = 0; r < GRID_SIZE; r++){
        if (board[r][col] === value) return false;
    }
    const boxRowStart = Math.floor(row / BOX_SIZE) * BOX_SIZE;
    const boxColStart = Math.floor(col / BOX_SIZE) * BOX_SIZE;
    for(let r = boxRowStart; r < boxRowStart + BOX_SIZE; r++){
        for(let c = boxColStart; c < boxColStart + BOX_SIZE; c++){
            if (board[r][c] === value) return false;
        }
    }
    return true;
}
function checkGroup(board, cells, onConflict) {
    const seen = new Map();
    for (const { row, col } of cells){
        const value = board[row][col];
        if (value === EMPTY_CELL) continue;
        const existing = seen.get(value);
        if (existing !== undefined) {
            for (const prev of existing){
                onConflict(prev.row, prev.col, value);
            }
            onConflict(row, col, value);
            existing.push({
                row,
                col
            });
        } else {
            seen.set(value, [
                {
                    row,
                    col
                }
            ]);
        }
    }
}


//# sourceURL=sudoku/validator.ts