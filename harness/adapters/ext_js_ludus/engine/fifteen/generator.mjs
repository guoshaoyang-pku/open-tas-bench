// Stripped verbatim from zxj0302/Ludus@7097dc6887 packages/games/src/fifteen/generator.ts
import { mulberry32, resolveSeed } from '../generator-config.mjs';
import { GOAL_GRID } from './types.mjs';
import { legalMoves, applyMove } from './rules.mjs';
import { computeFifteenDifficulty } from './difficulty.mjs';
function scrambleDepthFromRange(range, rng) {
    const score = range[0] + rng() * (range[1] - range[0]);
    if (score <= 33) return 10 + Math.floor(rng() * 11);
    if (score <= 66) return 20 + Math.floor(rng() * 21);
    return 40 + Math.floor(rng() * 41);
}
export function generateFifteenLevel(config) {
    const seed = resolveSeed(config);
    const rng = mulberry32(seed);
    const depth = config.gameParams?.scrambleDepth ?? scrambleDepthFromRange(config.difficultyRange, rng);
    let state = {
        grid: [
            ...GOAL_GRID
        ]
    };
    let lastEmptyIdx = -1;
    const maxRetries = 10;
    for(let retry = 0; retry < maxRetries; retry++){
        state = {
            grid: [
                ...GOAL_GRID
            ]
        };
        lastEmptyIdx = -1;
        for(let i = 0; i < depth; i++){
            const moves = legalMoves(state);
            const filtered = moves.filter((m)=>{
                const nextState = applyMove(state, m);
                return nextState.grid.indexOf(0) !== lastEmptyIdx;
            });
            const chosen = filtered.length > 0 ? filtered[Math.floor(rng() * filtered.length)] : moves[Math.floor(rng() * moves.length)];
            lastEmptyIdx = state.grid.indexOf(0);
            state = applyMove(state, chosen);
        }
        const isAlreadySolved = state.grid.every((v, i)=>v === GOAL_GRID[i]);
        if (!isAlreadySolved) break;
    }
    const difficulty = computeFifteenDifficulty(depth);
    return {
        schemaVersion: 1,
        gameId: 'fifteen',
        levelId: `fifteen-${seed}-${depth}`,
        initialState: {
            grid: state.grid,
            scrambleDepth: depth
        },
        difficulty,
        optimalSteps: null,
        uniqueSolution: false,
        generatedBy: 'random-walk',
        createdAt: new Date().toISOString()
    };
}


//# sourceURL=fifteen/generator.ts