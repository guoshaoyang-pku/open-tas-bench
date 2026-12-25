// Stripped verbatim from zxj0302/Ludus@7097dc6887 packages/games/src/lights-out/difficulty.ts
import { buildLightsOutMatrix, solveGF2, optimalSolution, hammingWeight } from './solver.mjs';
export function getDifficulty(state) {
    const A = buildLightsOutMatrix(state.n);
    const sol = solveGF2(A, state.grid);
    const optimal = optimalSolution(sol);
    const optimalSteps = optimal ? hammingWeight(optimal) : null;
    if (optimalSteps === 0) {
        return {
            score: 0,
            factors: {
                size: state.n,
                optimalSteps: 0,
                nullity: sol.nullity
            },
            labelKey: 'difficulty.easy'
        };
    }
    const sizeFactor = Math.max(0, (state.n - 3) / 7);
    const maxExpectedMoves = Math.max(5, Math.round(state.n * state.n * 0.6));
    const moveFactor = optimalSteps != null ? Math.min(optimalSteps / maxExpectedMoves, 1) : 0.5;
    const nonUniquePenalty = sol.nullity > 0 ? 10 : 0;
    const score = Math.round(sizeFactor * 20 + moveFactor * 80 + nonUniquePenalty);
    const clamped = Math.max(0, Math.min(100, score));
    const labelKey = clamped <= 33 ? 'difficulty.easy' : clamped <= 66 ? 'difficulty.medium' : 'difficulty.hard';
    return {
        score: clamped,
        factors: {
            size: state.n,
            optimalSteps: optimalSteps ?? -1,
            nullity: sol.nullity
        },
        labelKey
    };
}


//# sourceURL=lights-out/difficulty.ts