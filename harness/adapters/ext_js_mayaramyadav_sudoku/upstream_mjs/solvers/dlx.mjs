import { EMPTY_CELL } from '../sudoku/constants.mjs';
import { cloneBoard } from '../sudoku/board.mjs';
class Node {
    left = this;
    right = this;
    up = this;
    down = this;
    column;
    rowId;
    constructor(column, rowId){
        this.column = column;
        this.rowId = rowId;
    }
}
class ColumnNode extends Node {
    size = 0;
    name;
    constructor(name){
        super(null, -1);
        this.column = this;
        this.name = name;
    }
}
export const DLXEngine = {
    name: 'Dancing Links (DLX)',
    id: 'dlx',
    solve (board) {
        const start = performance.now();
        let stepCount = 0;
        let backtrackCount = 0;
        const { root } = buildExactCoverMatrix(board);
        const solution = [];
        let solvedBoard = null;
        function search() {
            if (root.right === root) {
                solvedBoard = reconstructBoard(solution, board);
                return true;
            }
            let c = root.right;
            let minSize = c.size;
            for(let j = root.right; j !== root; j = j.right){
                if (j.size < minSize) {
                    minSize = j.size;
                    c = j;
                }
            }
            if (minSize === 0) return false;
            cover(c);
            for(let r = c.down; r !== c; r = r.down){
                solution.push(r);
                stepCount++;
                for(let j = r.right; j !== r; j = j.right){
                    cover(j.column);
                }
                if (search()) return true;
                solution.pop();
                backtrackCount++;
                stepCount++;
                for(let j = r.left; j !== r; j = j.left){
                    uncover(j.column);
                }
            }
            uncover(c);
            return false;
        }
        const solved = search();
        return {
            solved,
            board: solvedBoard,
            durationMs: performance.now() - start,
            stepCount,
            backtrackCount
        };
    },
    solveWithSteps (board) {
        const start = performance.now();
        const steps = [];
        let stepCount = 0;
        let backtrackCount = 0;
        const { root } = buildExactCoverMatrix(board);
        const solution = [];
        let solvedBoard = null;
        function search() {
            if (root.right === root) {
                solvedBoard = reconstructBoard(solution, board);
                return true;
            }
            let c = root.right;
            let minSize = c.size;
            for(let j = root.right; j !== root; j = j.right){
                if (j.size < minSize) {
                    minSize = j.size;
                    c = j;
                }
            }
            if (minSize === 0) return false;
            cover(c);
            for(let r = c.down; r !== c; r = r.down){
                solution.push(r);
                const { row, col, val } = getDetailsFromRowId(r.rowId);
                steps.push({
                    type: 'place',
                    row,
                    col,
                    value: val
                });
                stepCount++;
                for(let j = r.right; j !== r; j = j.right){
                    cover(j.column);
                }
                if (search()) return true;
                solution.pop();
                steps.push({
                    type: 'backtrack',
                    row,
                    col,
                    value: val
                });
                backtrackCount++;
                stepCount++;
                for(let j = r.left; j !== r; j = j.left){
                    uncover(j.column);
                }
            }
            uncover(c);
            return false;
        }
        const solved = search();
        return {
            solved,
            board: solvedBoard,
            durationMs: performance.now() - start,
            stepCount,
            backtrackCount,
            steps
        };
    }
};
function cover(c) {
    c.right.left = c.left;
    c.left.right = c.right;
    for(let i = c.down; i !== c; i = i.down){
        for(let j = i.right; j !== i; j = j.right){
            j.down.up = j.up;
            j.up.down = j.down;
            j.column.size--;
        }
    }
}
function uncover(c) {
    for(let i = c.up; i !== c; i = i.up){
        for(let j = i.left; j !== i; j = j.left){
            j.column.size++;
            j.down.up = j;
            j.up.down = j;
        }
    }
    c.right.left = c;
    c.left.right = c;
}
function getDetailsFromRowId(rowId) {
    const val = rowId % 9 + 1;
    const col = Math.floor(rowId / 9) % 9;
    const row = Math.floor(rowId / 81);
    return {
        row,
        col,
        val
    };
}
function buildExactCoverMatrix(board) {
    const root = new ColumnNode(-1);
    const columns = [];
    for(let i = 0; i < 324; i++){
        const col = new ColumnNode(i);
        columns.push(col);
        col.left = root.left;
        col.right = root;
        root.left.right = col;
        root.left = col;
    }
    for(let r = 0; r < 9; r++){
        for(let c = 0; c < 9; c++){
            let startVal = 1;
            let endVal = 9;
            if (board[r][c] !== EMPTY_CELL) {
                startVal = board[r][c];
                endVal = startVal;
            }
            for(let v = startVal; v <= endVal; v++){
                const rowId = r * 81 + c * 9 + (v - 1);
                const c1 = r * 9 + c;
                const c2 = 81 + r * 9 + (v - 1);
                const c3 = 162 + c * 9 + (v - 1);
                const box = Math.floor(r / 3) * 3 + Math.floor(c / 3);
                const c4 = 243 + box * 9 + (v - 1);
                const indices = [
                    c1,
                    c2,
                    c3,
                    c4
                ];
                let rowStart = null;
                for (const idx of indices){
                    const colNode = columns[idx];
                    const newNode = new Node(colNode, rowId);
                    newNode.up = colNode.up;
                    newNode.down = colNode;
                    colNode.up.down = newNode;
                    colNode.up = newNode;
                    colNode.size++;
                    if (rowStart) {
                        newNode.left = rowStart.left;
                        newNode.right = rowStart;
                        rowStart.left.right = newNode;
                        rowStart.left = newNode;
                    } else {
                        rowStart = newNode;
                    }
                }
            }
        }
    }
    return {
        root
    };
}
function reconstructBoard(solution, originalBoard) {
    const result = cloneBoard(originalBoard);
    for (const node of solution){
        const { row, col, val } = getDetailsFromRowId(node.rowId);
        result[row][col] = val;
    }
    return result;
}


//# sourceURL=solvers/dlx.ts