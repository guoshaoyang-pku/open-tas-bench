import { EMPTY_CELL, INDICES, BOX_SIZE } from '../sudoku/constants.mjs';
import { cloneBoard, isBoardComplete } from '../sudoku/board.mjs';
import { cellKey, getCandidatesForCell } from '../sudoku/candidates.mjs';
export const ConstraintPropagationEngine = {
    name: 'Constraint Propagation',
    id: 'constraint-propagation',
    solve (board) {
        const start = performance.now();
        const workingBoard = cloneBoard(board);
        let stepCount = 0;
        let backtrackCount = 0;
        const candidates = new Map();
        for (const r of INDICES){
            for (const c of INDICES){
                if (workingBoard[r][c] === EMPTY_CELL) {
                    candidates.set(cellKey(r, c), getCandidatesForCell(workingBoard, r, c));
                }
            }
        }
        const propagateResult = propagate(workingBoard, candidates, ()=>{
            stepCount++;
        });
        if (propagateResult === 'solved') {
            return {
                solved: true,
                board: workingBoard,
                durationMs: performance.now() - start,
                stepCount,
                backtrackCount
            };
        } else if (propagateResult === 'unsolvable') {
            return {
                solved: false,
                board: null,
                durationMs: performance.now() - start,
                stepCount,
                backtrackCount
            };
        }
        const fallbackResult = backtrackFallback(workingBoard, candidates, ()=>{
            stepCount++;
        }, ()=>{
            backtrackCount++;
        });
        return {
            solved: fallbackResult,
            board: fallbackResult ? workingBoard : null,
            durationMs: performance.now() - start,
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
        const candidates = new Map();
        for (const r of INDICES){
            for (const c of INDICES){
                if (workingBoard[r][c] === EMPTY_CELL) {
                    candidates.set(cellKey(r, c), getCandidatesForCell(workingBoard, r, c));
                }
            }
        }
        const propagateResult = propagateWithSteps(workingBoard, candidates, steps, ()=>{
            stepCount++;
        });
        if (propagateResult === 'solved') {
            return {
                solved: true,
                board: workingBoard,
                durationMs: performance.now() - start,
                stepCount,
                backtrackCount,
                steps
            };
        } else if (propagateResult === 'unsolvable') {
            return {
                solved: false,
                board: null,
                durationMs: performance.now() - start,
                stepCount,
                backtrackCount,
                steps
            };
        }
        const fallbackResult = backtrackFallbackWithSteps(workingBoard, candidates, steps, ()=>{
            stepCount++;
        }, ()=>{
            backtrackCount++;
        });
        return {
            solved: fallbackResult,
            board: fallbackResult ? workingBoard : null,
            durationMs: performance.now() - start,
            stepCount,
            backtrackCount,
            steps
        };
    }
};
function getPeers(row, col) {
    const peers = [];
    for(let c = 0; c < 9; c++)if (c !== col) peers.push({
        row,
        col: c
    });
    for(let r = 0; r < 9; r++)if (r !== row) peers.push({
        row: r,
        col
    });
    const boxRowStart = Math.floor(row / BOX_SIZE) * BOX_SIZE;
    const boxColStart = Math.floor(col / BOX_SIZE) * BOX_SIZE;
    for(let r = boxRowStart; r < boxRowStart + BOX_SIZE; r++){
        for(let c = boxColStart; c < boxColStart + BOX_SIZE; c++){
            if (r !== row && c !== col) peers.push({
                row: r,
                col: c
            });
        }
    }
    return peers;
}
function propagate(board, candidates, onStep) {
    let changed = true;
    while(changed){
        changed = false;
        for (const [key, cands] of candidates.entries()){
            if (cands.size === 1) {
                const value = Array.from(cands)[0];
                const [rStr, cStr] = key.split(',');
                const r = parseInt(rStr, 10);
                const c = parseInt(cStr, 10);
                board[r][c] = value;
                candidates.delete(key);
                onStep();
                for (const peer of getPeers(r, c)){
                    const peerKey = cellKey(peer.row, peer.col);
                    const peerCands = candidates.get(peerKey);
                    if (peerCands && peerCands.has(value)) {
                        peerCands.delete(value);
                        changed = true;
                        if (peerCands.size === 0) return 'unsolvable';
                    }
                }
            }
        }
    }
    if (candidates.size === 0) return 'solved';
    return 'stuck';
}
function propagateWithSteps(board, candidates, steps, onStep) {
    let changed = true;
    while(changed){
        changed = false;
        for (const [key, cands] of candidates.entries()){
            if (cands.size === 1) {
                const value = Array.from(cands)[0];
                const [rStr, cStr] = key.split(',');
                const r = parseInt(rStr, 10);
                const c = parseInt(cStr, 10);
                board[r][c] = value;
                candidates.delete(key);
                steps.push({
                    type: 'place',
                    row: r,
                    col: c,
                    value
                });
                onStep();
                for (const peer of getPeers(r, c)){
                    const peerKey = cellKey(peer.row, peer.col);
                    const peerCands = candidates.get(peerKey);
                    if (peerCands && peerCands.has(value)) {
                        peerCands.delete(value);
                        changed = true;
                        if (peerCands.size === 0) return 'unsolvable';
                    }
                }
            }
        }
    }
    if (candidates.size === 0) return 'solved';
    return 'stuck';
}
function getBestCell(candidates) {
    let min = 10;
    let bestKey = null;
    for (const [key, cands] of candidates.entries()){
        if (cands.size > 0 && cands.size < min) {
            min = cands.size;
            bestKey = key;
        }
    }
    return bestKey;
}
function backtrackFallback(board, candidates, onStep, onBacktrack) {
    if (isBoardComplete(board)) return true;
    const bestKey = getBestCell(candidates);
    if (!bestKey) return false;
    const [rStr, cStr] = bestKey.split(',');
    const r = parseInt(rStr, 10);
    const c = parseInt(cStr, 10);
    const possibleValues = Array.from(candidates.get(bestKey));
    for (const val of possibleValues){
        board[r][c] = val;
        onStep();
        const newCandidates = new Map();
        for (const [k, v] of candidates.entries()){
            if (k !== bestKey) newCandidates.set(k, new Set(v));
        }
        let valid = true;
        for (const peer of getPeers(r, c)){
            const peerKey = cellKey(peer.row, peer.col);
            const pc = newCandidates.get(peerKey);
            if (pc && pc.has(val)) {
                pc.delete(val);
                if (pc.size === 0) {
                    valid = false;
                    break;
                }
            }
        }
        if (valid) {
            if (backtrackFallback(board, newCandidates, onStep, onBacktrack)) {
                return true;
            }
        }
        board[r][c] = EMPTY_CELL;
        onStep();
        onBacktrack();
    }
    return false;
}
function backtrackFallbackWithSteps(board, candidates, steps, onStep, onBacktrack) {
    if (isBoardComplete(board)) return true;
    const bestKey = getBestCell(candidates);
    if (!bestKey) return false;
    const [rStr, cStr] = bestKey.split(',');
    const r = parseInt(rStr, 10);
    const c = parseInt(cStr, 10);
    const possibleValues = Array.from(candidates.get(bestKey));
    for (const val of possibleValues){
        board[r][c] = val;
        steps.push({
            type: 'place',
            row: r,
            col: c,
            value: val
        });
        onStep();
        const newCandidates = new Map();
        for (const [k, v] of candidates.entries()){
            if (k !== bestKey) newCandidates.set(k, new Set(v));
        }
        let valid = true;
        for (const peer of getPeers(r, c)){
            const peerKey = cellKey(peer.row, peer.col);
            const pc = newCandidates.get(peerKey);
            if (pc && pc.has(val)) {
                pc.delete(val);
                if (pc.size === 0) {
                    valid = false;
                    break;
                }
            }
        }
        if (valid) {
            if (backtrackFallbackWithSteps(board, newCandidates, steps, onStep, onBacktrack)) {
                return true;
            }
        }
        board[r][c] = EMPTY_CELL;
        steps.push({
            type: 'backtrack',
            row: r,
            col: c,
            value: val
        });
        onStep();
        onBacktrack();
    }
    return false;
}


//# sourceURL=solvers/constraint-propagation.ts
export { propagate, propagateWithSteps, getPeers };
