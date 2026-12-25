// Stripped verbatim from zxj0302/Ludus@7097dc6887 packages/games/src/fifteen/rules.ts
import { GOAL_GRID, SIZE } from './types.mjs';
import { computeFifteenDifficulty } from './difficulty.mjs';
import { manhattanDistance } from './solver.mjs';
export function createInitialState() {
    return {
        grid: [
            ...GOAL_GRID
        ]
    };
}
export function findEmpty(grid) {
    return grid.indexOf(0);
}
export function legalMoves(state) {
    const emptyIdx = findEmpty(state.grid);
    const row = Math.floor(emptyIdx / SIZE);
    const col = emptyIdx % SIZE;
    const moves = [];
    if (row > 0) moves.push({
        tileIndex: emptyIdx - SIZE
    });
    if (row < SIZE - 1) moves.push({
        tileIndex: emptyIdx + SIZE
    });
    if (col > 0) moves.push({
        tileIndex: emptyIdx - 1
    });
    if (col < SIZE - 1) moves.push({
        tileIndex: emptyIdx + 1
    });
    return moves;
}
export function applyMove(state, move) {
    const emptyIdx = findEmpty(state.grid);
    const { tileIndex } = move;
    const dr = Math.abs(Math.floor(tileIndex / SIZE) - Math.floor(emptyIdx / SIZE));
    const dc = Math.abs(tileIndex % SIZE - emptyIdx % SIZE);
    if (dr + dc !== 1) return state;
    if (state.grid[tileIndex] === 0) return state;
    const newGrid = [
        ...state.grid
    ];
    newGrid[emptyIdx] = newGrid[tileIndex];
    newGrid[tileIndex] = 0;
    return {
        ...state,
        grid: newGrid
    };
}
export function isSolved(state) {
    for(let i = 0; i < 16; i++){
        if (state.grid[i] !== GOAL_GRID[i]) return false;
    }
    return true;
}
export function getDifficulty(state) {
    if (state.scrambleDepth != null) {
        return computeFifteenDifficulty(state.scrambleDepth);
    }
    const dist = manhattanDistance(state.grid);
    const maxDist = 60;
    const score = Math.min(100, Math.round(dist / maxDist * 100));
    let labelKey;
    if (score <= 33) labelKey = 'difficulty.easy';
    else if (score <= 66) labelKey = 'difficulty.medium';
    else labelKey = 'difficulty.hard';
    return {
        score,
        factors: {
            manhattanDistance: dist
        },
        labelKey
    };
}


//# sourceURL=fifteen/rules.ts