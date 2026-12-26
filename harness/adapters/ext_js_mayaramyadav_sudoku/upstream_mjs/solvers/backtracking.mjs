import { DIGITS, EMPTY_CELL } from '../sudoku/constants.mjs';
import { cloneBoard } from '../sudoku/board.mjs';
import { isValidPlacement } from '../sudoku/validator.mjs';
import { findMostConstrainedCell } from '../sudoku/candidates.mjs';
export const BacktrackingEngine = {
    name: 'Backtracking (MRV)',
    id: 'backtracking',
    solve (board) {
        const start = performance.now();
        const workingBoard = cloneBoard(board);
        let stepCount = 0;
        let backtrackCount = 0;
        function solveRecursive() {
            const cell = findMostConstrainedCell(workingBoard);
            if (!cell) return true;
            const { row, col } = cell;
            for (const d of DIGITS){
                if (isValidPlacement(workingBoard, row, col, d)) {
                    workingBoard[row][col] = d;
                    stepCount++;
                    if (solveRecursive()) {
                        return true;
                    }
                    workingBoard[row][col] = EMPTY_CELL;
                    stepCount++;
                    backtrackCount++;
                }
            }
            return false;
        }
        const solved = solveRecursive();
        const durationMs = performance.now() - start;
        return {
            solved,
            board: solved ? workingBoard : null,
            durationMs,
            stepCount,
            backtrackCount
        };
    },
    solveWithSteps (board) {
        const start = performance.now();
        const workingBoard = cloneBoard(board);
        const steps = [];
        let stepCount = 0;
        let backtrackCount = 0;
        function solveRecursive() {
            const cell = findMostConstrainedCell(workingBoard);
            if (!cell) return true;
            const { row, col } = cell;
            for (const d of DIGITS){
                if (isValidPlacement(workingBoard, row, col, d)) {
                    workingBoard[row][col] = d;
                    steps.push({
                        type: 'place',
                        row,
                        col,
                        value: d
                    });
                    stepCount++;
                    if (solveRecursive()) {
                        return true;
                    }
                    workingBoard[row][col] = EMPTY_CELL;
                    steps.push({
                        type: 'backtrack',
                        row,
                        col,
                        value: d
                    });
                    stepCount++;
                    backtrackCount++;
                }
            }
            return false;
        }
        const solved = solveRecursive();
        const durationMs = performance.now() - start;
        return {
            solved,
            board: solved ? workingBoard : null,
            durationMs,
            stepCount,
            backtrackCount,
            steps
        };
    }
};


//# sourceURL=solvers/backtracking.ts