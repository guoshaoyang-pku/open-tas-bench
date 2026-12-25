// Stripped verbatim from zxj0302/Ludus@7097dc6887 packages/games/src/lights-out/rules.ts
import { buildLightsOutMatrix, solveGF2WithTrace, optimalSolution, applyMoveToGrid } from './solver.mjs';
export function createLightsOutState(n = 5) {
    return {
        n,
        grid: new Array(n * n).fill(0)
    };
}
export function createLightsOutStateFromGrid(grid, n) {
    const size = n ?? Math.round(Math.sqrt(grid.length));
    return {
        n: size,
        grid: [
            ...grid
        ]
    };
}
export function legalMoves(state) {
    const moves = [];
    for(let r = 0; r < state.n; r++){
        for(let c = 0; c < state.n; c++){
            moves.push({
                row: r,
                col: c
            });
        }
    }
    return moves;
}
export function applyMove(state, move) {
    const grid = [
        ...state.grid
    ];
    applyMoveToGrid(grid, state.n, move.row, move.col);
    return {
        n: state.n,
        grid
    };
}
export function isSolved(state) {
    return state.grid.every((cell)=>cell === 0);
}
export { getDifficulty } from './difficulty.mjs';
export function solveLightsOut(state) {
    const { n, grid } = state;
    const A = buildLightsOutMatrix(n);
    const sol = solveGF2WithTrace(A, grid);
    const optimal = optimalSolution(sol);
    const moves = [];
    if (optimal) {
        for(let i = 0; i < optimal.length; i++){
            if (optimal[i] === 1) {
                moves.push({
                    row: Math.floor(i / n),
                    col: i % n
                });
            }
        }
    }
    return {
        solvable: sol.particular !== null,
        moves,
        trace: {
            type: 'matrix-transform',
            steps: sol.eliminationSteps.map((s)=>({
                    description: s.descriptionKey,
                    data: s
                })),
            visualizationData: {
                matrix: A,
                vector: grid,
                solution: optimal,
                rank: sol.rank,
                nullity: sol.nullity,
                nullSpace: sol.nullSpace,
                eliminationSteps: sol.eliminationSteps
            }
        },
        stats: {
            nodesExplored: 1,
            timeMs: -1,
            solutionLength: moves.length,
            solverName: 'GF(2) Gaussian Elimination'
        }
    };
}


//# sourceURL=lights-out/rules.ts