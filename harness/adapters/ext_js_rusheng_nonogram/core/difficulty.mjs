import { clueCount, clueMax } from './clues.mjs';
import { createBoard, createLimits, createSolverContext, countSolutions, resetStats, solveFirst } from './solver.mjs';
const clock = ()=>typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
function staticMetrics(puzzle) {
    const { width, height, solution } = puzzle;
    let filled = 0;
    for(let i = 0; i < solution.length; i++)if (solution[i]) filled++;
    let maxClue = 0;
    for (const line of puzzle.rowClues)maxClue = Math.max(maxClue, clueMax(line));
    for (const line of puzzle.colClues)maxClue = Math.max(maxClue, clueMax(line));
    const rowMax = puzzle.rowClues.map(clueMax);
    const colMax = puzzle.colClues.map(clueMax);
    let longCrossings = 0;
    for(let y = 0; y < height; y++){
        if (rowMax[y] * 2 < width) continue;
        for(let x = 0; x < width; x++){
            if (colMax[x] * 2 >= height) longCrossings++;
        }
    }
    return {
        fillRatio: filled / (width * height),
        maxClue,
        clueCount: clueCount(puzzle.rowClues) + clueCount(puzzle.colClues),
        longCrossings
    };
}
export function analyzePuzzle(puzzle, opts = {}) {
    const t0 = clock();
    const nodeLimit = opts.nodeLimit ?? 40_000;
    const timeLimitMs = opts.timeLimitMs ?? 500;
    const deadline = t0 + timeLimitMs;
    const ctx = createSolverContext(puzzle);
    const board = createBoard(puzzle.width * puzzle.height);
    resetStats(ctx);
    const limitsA = createLimits({
        nodeLimit: Math.max(2_000, Math.floor(nodeLimit / 4)),
        timeLimitMs
    });
    const { solution, stats } = solveFirst(ctx, board, limitsA);
    let unique;
    let truncated = stats.truncated;
    if (solution) {
        if (stats.guesses === 0) {
            unique = true;
        } else if (opts.assumeUnique) {
            unique = true;
        } else if (opts.checkUniqueness === false) {
            unique = 'unknown';
        } else {
            const remaining = Math.max(1, deadline - clock());
            const ctx2 = createSolverContext(puzzle);
            const board2 = createBoard(puzzle.width * puzzle.height);
            const limitsB = createLimits({
                nodeLimit,
                timeLimitMs: remaining
            });
            const counted = countSolutions(ctx2, board2, 2, limitsB);
            if (counted.truncated) {
                unique = 'unknown';
                truncated = true;
            } else {
                unique = counted.count === 1;
            }
        }
    } else {
        unique = 'unknown';
    }
    const base = staticMetrics(puzzle);
    const metrics = {
        guesses: stats.guesses,
        failedGuesses: stats.failedGuesses,
        solutionDepth: stats.solutionDepth,
        propagationRounds: stats.rounds,
        deducedCells: stats.deduced,
        nodes: stats.nodes,
        fillRatio: base.fillRatio,
        maxClue: base.maxClue,
        clueCount: base.clueCount,
        longCrossings: base.longCrossings,
        timeMs: clock() - t0,
        truncated
    };
    const difficulty = classifyDifficulty(metrics, puzzle.width, puzzle.height);
    return {
        unique,
        solution,
        metrics,
        difficulty,
        score: solverDifficultyScore(metrics, puzzle.width, puzzle.height)
    };
}
const TIER_ORDER = {
    easy: 0,
    medium: 1,
    hard: 2,
    expert: 3
};
export function tierRank(difficulty) {
    return TIER_ORDER[difficulty];
}
export function sizeFloorFor(width, height) {
    const maxDim = Math.max(width, height);
    return maxDim <= 10 ? 'easy' : maxDim <= 15 ? 'medium' : maxDim <= 19 ? 'hard' : 'expert';
}
export function isDifficultyReachable(difficulty, width, height) {
    return tierRank(difficulty) >= tierRank(sizeFloorFor(width, height));
}
function higher(a, b) {
    return TIER_ORDER[a] >= TIER_ORDER[b] ? a : b;
}
export function classifyDifficulty(m, width, height) {
    const maxDim = Math.max(width, height);
    let tier;
    if (m.guesses === 0) tier = 'easy';
    else if (m.guesses <= 2) tier = 'medium';
    else if (m.guesses <= 10) tier = 'hard';
    else tier = 'expert';
    if (m.solutionDepth >= 4) tier = higher(tier, 'expert');
    else if (m.solutionDepth >= 3) tier = higher(tier, 'hard');
    tier = higher(tier, sizeFloorFor(width, height));
    if (m.longCrossings >= 4 && maxDim >= 16) tier = higher(tier, 'hard');
    return tier;
}
export function solverDifficultyScore(m, width, height) {
    const maxDim = Math.max(width, height);
    const sizeFactor = Math.min(1, Math.max(0, (maxDim - 5) / 20));
    const score = 45 * Math.min(1, m.guesses / 20) + 20 * Math.min(1, m.solutionDepth / 4) + 10 * Math.min(1, m.propagationRounds / 80) + 15 * Math.min(1, m.longCrossings / 8) + 10 * Math.min(1, m.failedGuesses / 10) + 10 * sizeFactor;
    return Math.round(Math.min(100, score));
}
export function assessPuzzle(puzzle, opts = {}) {
    const res = analyzePuzzle(puzzle, opts);
    return {
        difficulty: res.difficulty,
        score: res.score,
        metrics: res.metrics,
        unique: res.unique
    };
}


//# sourceURL=difficulty.ts