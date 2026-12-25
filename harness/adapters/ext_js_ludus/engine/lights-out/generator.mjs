// Stripped verbatim from zxj0302/Ludus@7097dc6887 packages/games/src/lights-out/generator.ts
import { buildLightsOutMatrix, solveGF2, optimalSolution, hammingWeight, applyMoveToGrid } from './solver.mjs';
import { getDifficulty } from './difficulty.mjs';
import { mulberry32, readBoolParam, readNumParam, resolveSeed } from '../generator-config.mjs';
function deriveDefaultMoveBounds(range, n) {
    const maxBoardMoves = Math.max(5, Math.min(20, n * n - 3));
    if (!range) return [
        3,
        Math.min(15, maxBoardMoves)
    ];
    const [lo, hi] = range;
    if (hi <= 33) {
        return [
            2,
            Math.min(4, maxBoardMoves)
        ];
    }
    if (lo >= 67) {
        const minHard = Math.min(12, maxBoardMoves);
        return [
            minHard,
            Math.max(minHard, Math.min(16, maxBoardMoves))
        ];
    }
    if (lo >= 34 && hi <= 66) {
        const minMed = Math.min(6, maxBoardMoves);
        return [
            minMed,
            Math.max(minMed, Math.min(10, maxBoardMoves))
        ];
    }
    return [
        3,
        Math.min(15, maxBoardMoves)
    ];
}
export function generateLightsOutLevel(config) {
    const n = config.size ?? config.n ?? 5;
    const [defaultMinMoves, defaultMaxMoves] = deriveDefaultMoveBounds(config.difficultyRange, n);
    const minMoves = Math.max(1, readNumParam(config, 'minMoves', config.minMoves ?? defaultMinMoves));
    const maxMoves = Math.max(minMoves, readNumParam(config, 'maxMoves', config.maxMoves ?? defaultMaxMoves));
    let requireUnique = readBoolParam(config, 'requireUniqueSolution', config.requireUniqueSolution ?? config.requireUnique ?? true);
    const requireOptimal = readBoolParam(config, 'requireKnownOptimal', config.requireKnownOptimal ?? config.requireOptimal ?? true);
    const seed = resolveSeed(config);
    const rand = mulberry32(seed);
    const A = buildLightsOutMatrix(n);
    const N = n * n;
    const solCheck = solveGF2(A, new Array(N).fill(0));
    const canBeUnique = solCheck.nullity === 0;
    if (requireUnique && !canBeUnique) {
        requireUnique = false;
    }
    let attempts = 0;
    const maxAttempts = 100;
    while(attempts < maxAttempts){
        attempts++;
        const moves = [];
        const moveCount = minMoves + Math.floor(rand() * (maxMoves - minMoves + 1));
        const currentGrid = new Array(N).fill(0);
        const pressedCells = new Set();
        let step = 0;
        let pickRetries = 0;
        const maxPickRetries = moveCount * 3;
        while(step < moveCount && pickRetries < maxPickRetries){
            const idx = Math.floor(rand() * N);
            const row = Math.floor(idx / n);
            const col = idx % n;
            if (pressedCells.has(idx)) {
                pickRetries++;
                continue;
            }
            pressedCells.add(idx);
            applyMoveToGrid(currentGrid, n, row, col);
            moves.push({
                row,
                col
            });
            step++;
        }
        const sol = solveGF2(A, currentGrid);
        if (sol.particular === null) continue;
        const unique = sol.nullity === 0;
        if (requireUnique && !unique) continue;
        const optimal = optimalSolution(sol);
        const optimalSteps = optimal ? hammingWeight(optimal) : null;
        const actualMoves = moves.length;
        if (requireOptimal && optimalSteps !== null && actualMoves > optimalSteps) continue;
        const levelId = `lights-out-${n}x${n}-${seed}-${attempts}`;
        const initialState = {
            n,
            grid: currentGrid
        };
        const difficulty = getDifficulty(initialState);
        return {
            schemaVersion: 1,
            gameId: 'lights-out',
            levelId,
            initialState: initialState,
            difficulty,
            optimalSteps,
            uniqueSolution: unique,
            generatedBy: 'reverse-solve-gf2',
            createdAt: new Date().toISOString()
        };
    }
    if (requireUnique || requireOptimal) {
        throw new Error(`Failed to generate lights-out level (n=${n}) meeting requirements after ${maxAttempts} attempts`);
    }
    const fallbackGrid = new Array(N).fill(0);
    for(let i = 0; i < Math.min(minMoves, 5); i++){
        const idx = Math.floor(rand() * N);
        applyMoveToGrid(fallbackGrid, n, Math.floor(idx / n), idx % n);
    }
    return {
        schemaVersion: 1,
        gameId: 'lights-out',
        levelId: `lights-out-${n}x${n}-fallback-${seed}`,
        initialState: {
            n,
            grid: fallbackGrid
        },
        difficulty: {
            score: 20,
            factors: {
                size: n
            },
            labelKey: 'difficulty.easy'
        },
        optimalSteps: null,
        uniqueSolution: false,
        generatedBy: 'reverse-solve-gf2-fallback',
        createdAt: new Date().toISOString()
    };
}


//# sourceURL=lights-out/generator.ts