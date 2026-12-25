import { DIFFICULTY_META, isDifficulty } from './types.mjs';
import { computeClues } from './clues.mjs';
import { analyzePuzzle, isDifficultyReachable } from './difficulty.mjs';
import { createBoard, createLimits, createSolverContext, countSolutions } from './solver.mjs';
import { chance, createRng, pick, randFloat, randInt } from './rng.mjs';
const clock = ()=>typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
export const GENERATION_TIME_BUDGET_MS = 4000;
export const UNLIMITED_TIME_BUDGET_MS = Number.POSITIVE_INFINITY;
export function defaultMaxAttempts(difficulty) {
    if (difficulty === 'hard') return 1200;
    if (difficulty === 'medium') return 600;
    return 200;
}
export function defaultTimeBudget(width, height, difficulty = 'easy') {
    const base = Math.min(900, Math.max(320, Math.round(width * height * 1.6)));
    return difficulty === 'hard' ? Math.max(base, 1500) : base;
}
export function boardSizeFor(difficulty) {
    const size = boardSideFor(difficulty);
    return {
        width: size,
        height: size
    };
}
export function boardSideFor(difficulty) {
    return DIFFICULTY_META[difficulty].boardSize;
}
export const DEGENERATE_LINE_CAP = {
    easy: 1,
    medium: 1,
    hard: 0,
    expert: 0
};
const CLEAN_SEARCH_MARGIN_MS = 400;
const PATTERN_PARAMS = {
    easy: {
        blobCount: 2,
        scatterCount: 0,
        noise: 0,
        smoothing: 3,
        symmetryPool: [
            'vertical',
            'horizontal',
            'quad',
            'none'
        ]
    },
    medium: {
        blobCount: 3,
        scatterCount: 1,
        noise: 0.015,
        smoothing: 2,
        symmetryPool: [
            'vertical',
            'horizontal',
            'quad',
            'none'
        ]
    },
    hard: {
        blobCount: 11,
        scatterCount: 20,
        noise: 0.2,
        smoothing: 0,
        symmetryPool: [
            'none'
        ]
    },
    expert: {
        blobCount: 7,
        scatterCount: 11,
        noise: 0.12,
        smoothing: 1,
        symmetryPool: [
            'vertical',
            'horizontal',
            'none',
            'none'
        ]
    }
};
function mirrorIndices(width, height, x, y, symmetry, out) {
    out.length = 0;
    const add = (px, py)=>{
        const idx = py * width + px;
        if (!out.includes(idx)) out.push(idx);
    };
    add(x, y);
    if (symmetry === 'vertical' || symmetry === 'quad') add(width - 1 - x, y);
    if (symmetry === 'horizontal' || symmetry === 'quad') add(x, height - 1 - y);
    if (symmetry === 'quad') add(width - 1 - x, height - 1 - y);
}
function growBlobs(grid, width, height, region, rng, blobs, totalCells, symmetry, scratch) {
    const perBlob = Math.max(1, Math.round(totalCells / blobs));
    const setFilled = (x, y)=>{
        mirrorIndices(width, height, x, y, symmetry, scratch);
        for (const idx of scratch)grid[idx] = 1;
    };
    for(let b = 0; b < blobs; b++){
        let x = randInt(rng, region.x0, region.x1 - 1);
        let y = randInt(rng, region.y0, region.y1 - 1);
        let dx = pick(rng, [
            1,
            -1,
            0,
            0
        ]);
        let dy = dx === 0 ? pick(rng, [
            1,
            -1
        ]) : 0;
        let placed = 0;
        let guard = 0;
        while(placed < perBlob && guard++ < perBlob * 12){
            const before = grid[y * width + x];
            setFilled(x, y);
            if (chance(rng, 0.35)) {
                const nx = Math.min(region.x1 - 1, Math.max(region.x0, x + randInt(rng, -1, 1)));
                const ny = Math.min(region.y1 - 1, Math.max(region.y0, y + randInt(rng, -1, 1)));
                setFilled(nx, ny);
            }
            if (!before) placed++;
            const roll = rng();
            if (roll < 0.35) {
                dx = randInt(rng, -1, 1);
                dy = randInt(rng, -1, 1);
                if (dx === 0 && dy === 0) dx = 1;
            } else if (roll < 0.5) {
                const t = dx;
                dx = dy;
                dy = -t;
            }
            x += dx;
            y += dy;
            if (x < region.x0 || x >= region.x1) dx = -dx;
            if (y < region.y0 || y >= region.y1) dy = -dy;
            x = Math.min(region.x1 - 1, Math.max(region.x0, x));
            y = Math.min(region.y1 - 1, Math.max(region.y0, y));
        }
    }
}
function smooth(grid, width, height, passes) {
    if (passes <= 0) return;
    const next = new Uint8Array(grid.length);
    for(let pass = 0; pass < passes; pass++){
        for(let y = 0; y < height; y++){
            for(let x = 0; x < width; x++){
                let neighbours = 0;
                for(let dy = -1; dy <= 1; dy++){
                    for(let dx = -1; dx <= 1; dx++){
                        if (dx === 0 && dy === 0) continue;
                        const nx = x + dx;
                        const ny = y + dy;
                        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
                        if (grid[ny * width + nx]) neighbours++;
                    }
                }
                const self = grid[y * width + x];
                next[y * width + x] = self ? neighbours >= 2 ? 1 : 0 : neighbours >= 5 ? 1 : 0;
            }
        }
        grid.set(next);
    }
}
function adjustFillRatio(grid, width, height, rng, target, symmetry, scratch) {
    const size = width * height;
    const countFilled = ()=>{
        let n = 0;
        for(let i = 0; i < size; i++)if (grid[i]) n++;
        return n;
    };
    let filled = countFilled();
    let guard = 0;
    while(filled / size < target - 0.02 && guard++ < size * 4){
        const x = randInt(rng, 0, width - 1);
        const y = randInt(rng, 0, height - 1);
        if (grid[y * width + x]) continue;
        let neighbours = 0;
        for(let dy = -1; dy <= 1; dy++){
            for(let dx = -1; dx <= 1; dx++){
                const nx = x + dx;
                const ny = y + dy;
                if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
                if (grid[ny * width + nx]) neighbours++;
            }
        }
        if (neighbours === 0 && rng() > 0.15) continue;
        mirrorIndices(width, height, x, y, symmetry, scratch);
        for (const idx of scratch)grid[idx] = 1;
        filled = countFilled();
    }
    guard = 0;
    while(filled / size > target + 0.02 && guard++ < size * 4){
        const x = randInt(rng, 0, width - 1);
        const y = randInt(rng, 0, height - 1);
        if (!grid[y * width + x]) continue;
        mirrorIndices(width, height, x, y, symmetry, scratch);
        for (const idx of scratch)grid[idx] = 0;
        filled = countFilled();
    }
}
export function countDegenerateLines(solution, width, height) {
    let count = 0;
    for(let y = 0; y < height; y++){
        const offset = y * width;
        let filled = 0;
        for(let x = 0; x < width; x++)if (solution[offset + x]) filled++;
        if (filled === 0 || filled === width) count++;
    }
    for(let x = 0; x < width; x++){
        let filled = 0;
        for(let y = 0; y < height; y++)if (solution[y * width + x]) filled++;
        if (filled === 0 || filled === height) count++;
    }
    return count;
}
export function qualityMetricsOf(result) {
    const { puzzle, metrics, score } = result;
    return {
        fillRate: metrics.fillRatio,
        clueCount: metrics.clueCount,
        degenerateLines: countDegenerateLines(puzzle.solution, puzzle.width, puzzle.height),
        difficultyScore: score,
        guesses: metrics.guesses,
        solutionDepth: metrics.solutionDepth,
        propagationRounds: metrics.propagationRounds
    };
}
function reduceDegenerateLines(grid, width, height, rng) {
    const rowCount = new Int32Array(height);
    const colCount = new Int32Array(width);
    const recount = ()=>{
        rowCount.fill(0);
        colCount.fill(0);
        for(let y = 0; y < height; y++){
            for(let x = 0; x < width; x++){
                if (grid[y * width + x]) {
                    rowCount[y]++;
                    colCount[x]++;
                }
            }
        }
    };
    const neighbours = (x, y)=>{
        let n = 0;
        for(let dy = -1; dy <= 1; dy++){
            const ny = y + dy;
            if (ny < 0 || ny >= height) continue;
            for(let dx = -1; dx <= 1; dx++){
                if (dx === 0 && dy === 0) continue;
                const nx = x + dx;
                if (nx < 0 || nx >= width) continue;
                if (grid[ny * width + nx]) n++;
            }
        }
        return n;
    };
    let changed = false;
    recount();
    for(let pass = 0; pass < 4; pass++){
        let dirty = false;
        for(let y = 0; y < height; y++){
            if (rowCount[y] === 0) {
                let bestX = -1;
                let bestScore = -1;
                let fallbackX = -1;
                for(let x = 0; x < width; x++){
                    if (grid[y * width + x]) continue;
                    if (fallbackX < 0) fallbackX = x;
                    if (colCount[x] === height - 1) continue;
                    const score = neighbours(x, y);
                    if (score > bestScore || score === bestScore && rng() < 0.35) {
                        bestScore = score;
                        bestX = x;
                    }
                }
                if (bestX < 0) bestX = fallbackX;
                if (bestX >= 0) {
                    grid[y * width + bestX] = 1;
                    rowCount[y]++;
                    colCount[bestX]++;
                    dirty = true;
                }
            } else if (rowCount[y] === width) {
                let bestX = -1;
                let bestScore = -1;
                for(let x = 0; x < width; x++){
                    if (colCount[x] < 2) continue;
                    const score = neighbours(x, y);
                    if (score > bestScore || score === bestScore && rng() < 0.35) {
                        bestScore = score;
                        bestX = x;
                    }
                }
                if (bestX >= 0) {
                    grid[y * width + bestX] = 0;
                    rowCount[y]--;
                    colCount[bestX]--;
                    dirty = true;
                }
            }
        }
        for(let x = 0; x < width; x++){
            if (colCount[x] === 0) {
                let bestY = -1;
                let bestScore = -1;
                let fallbackY = -1;
                for(let y = 0; y < height; y++){
                    if (grid[y * width + x]) continue;
                    if (rowCount[y] === width - 1) continue;
                    if (fallbackY < 0) fallbackY = y;
                    const score = neighbours(x, y);
                    if (score > bestScore || score === bestScore && rng() < 0.35) {
                        bestScore = score;
                        bestY = y;
                    }
                }
                if (bestY < 0) bestY = fallbackY;
                if (bestY >= 0) {
                    grid[bestY * width + x] = 1;
                    colCount[x]++;
                    rowCount[bestY]++;
                    dirty = true;
                }
            } else if (colCount[x] === height) {
                let bestY = -1;
                let bestScore = -1;
                for(let y = 0; y < height; y++){
                    if (rowCount[y] < 2) continue;
                    const score = neighbours(x, y);
                    if (score > bestScore || score === bestScore && rng() < 0.35) {
                        bestScore = score;
                        bestY = y;
                    }
                }
                if (bestY >= 0) {
                    grid[bestY * width + x] = 0;
                    colCount[x]--;
                    rowCount[bestY]--;
                    dirty = true;
                }
            }
        }
        if (!dirty) break;
        changed = true;
    }
    return changed;
}
function isInteresting(grid, width, height) {
    const { rowClues, colClues } = computeClues(grid, width, height);
    const rows = new Set(rowClues.map((c)=>c.join(',')));
    const cols = new Set(colClues.map((c)=>c.join(',')));
    let rowFull = 0;
    let colFull = 0;
    for (const c of rowClues)if (c.length === 1 && c[0] === width) rowFull++;
    for (const c of colClues)if (c.length === 1 && c[0] === height) colFull++;
    let filled = 0;
    for(let i = 0; i < grid.length; i++)if (grid[i]) filled++;
    const ratio = filled / (width * height);
    return rows.size >= 3 && cols.size >= 3 && rowFull <= height / 2 && colFull <= width / 2 && ratio > 0.15 && ratio < 0.85;
}
export function generatePattern(width, height, difficulty, seed, overrides) {
    const rng = createRng(seed);
    const params = {
        ...PATTERN_PARAMS[difficulty],
        ...overrides
    };
    const meta = DIFFICULTY_META[difficulty];
    const symmetry = pick(rng, params.symmetryPool);
    const grid = new Uint8Array(width * height);
    const scratch = [];
    const region = {
        x0: 0,
        x1: symmetry === 'vertical' || symmetry === 'quad' ? Math.ceil(width / 2) : width,
        y0: 0,
        y1: symmetry === 'horizontal' || symmetry === 'quad' ? Math.ceil(height / 2) : height
    };
    const target = randFloat(rng, meta.fillMin, meta.fillMax);
    const regionCells = (region.x1 - region.x0) * (region.y1 - region.y0);
    const blobCount = Math.max(1, randInt(rng, Math.max(1, params.blobCount - 1), params.blobCount + 1));
    const scatterCount = params.scatterCount > 0 ? randInt(rng, 0, params.scatterCount + 2) : 0;
    growBlobs(grid, width, height, region, rng, blobCount, Math.round(regionCells * target * 0.8), symmetry, scratch);
    for(let s = 0; s < scatterCount; s++){
        const x = randInt(rng, region.x0, region.x1 - 1);
        const y = randInt(rng, region.y0, region.y1 - 1);
        const size = randInt(rng, 1, 3);
        for(let k = 0; k < size; k++){
            const px = Math.min(region.x1 - 1, Math.max(region.x0, x + randInt(rng, -1, 1)));
            const py = Math.min(region.y1 - 1, Math.max(region.y0, y + randInt(rng, -1, 1)));
            mirrorIndices(width, height, px, py, symmetry, scratch);
            for (const idx of scratch)grid[idx] = 1;
        }
    }
    if (params.noise > 0) {
        const noisePixels = Math.round(regionCells * params.noise);
        for(let n = 0; n < noisePixels; n++){
            const x = randInt(rng, region.x0, region.x1 - 1);
            const y = randInt(rng, region.y0, region.y1 - 1);
            mirrorIndices(width, height, x, y, symmetry, scratch);
            for (const idx of scratch)grid[idx] = grid[idx] ? 0 : 1;
        }
    }
    smooth(grid, width, height, params.smoothing);
    adjustFillRatio(grid, width, height, rng, target, symmetry, scratch);
    return grid;
}
function isUniqueSolution(width, height, solution) {
    const { rowClues, colClues } = computeClues(solution, width, height);
    const puzzle = {
        id: 'probe',
        width,
        height,
        solution,
        rowClues,
        colClues,
        difficulty: 'easy',
        seed: 'probe'
    };
    const ctx = createSolverContext(puzzle);
    const board = createBoard(width * height);
    const counted = countSolutions(ctx, board, 2, createLimits({
        nodeLimit: 40_000,
        timeLimitMs: 400
    }));
    return !counted.truncated && counted.count === 1;
}
function fallbackPattern(width, height) {
    const combos = [
        [
            0.62,
            2
        ],
        [
            0.7,
            3
        ],
        [
            0.56,
            1
        ],
        [
            0.8,
            5
        ]
    ];
    for (const [ratio, step] of combos){
        const len = Math.max(2, Math.ceil(width * ratio));
        if (len * 2 <= width || len >= width) continue;
        const span = width - len + 1;
        const grid = new Uint8Array(width * height);
        for(let y = 0; y < height; y++){
            const start = y * step % span;
            for(let x = start; x < start + len; x++)grid[y * width + x] = 1;
        }
        if (countDegenerateLines(grid, width, height) === 0 && isUniqueSolution(width, height, grid)) return grid;
    }
    const grid = new Uint8Array(width * height);
    for(let y = 0; y < height; y += 2){
        for(let x = 0; x < width; x++)grid[y * width + x] = 1;
    }
    return grid;
}
function repairToUnique(width, height, difficulty, seed, initial, rng, deadline, remaining) {
    let solution = initial;
    let best = null;
    for(let step = 0; step < 16; step++){
        const puzzle = buildPuzzle(width, height, difficulty, seed, solution);
        const ctx = createSolverContext(puzzle);
        const board = createBoard(puzzle.width * puzzle.height);
        const limits = createLimits({
            nodeLimit: 20_000,
            timeLimitMs: Math.max(8, Math.min(deadline - clock(), remaining * 0.5, 90))
        });
        const counted = countSolutions(ctx, board, 2, limits);
        if (counted.truncated) break;
        if (counted.count <= 1) {
            const degenerate = countDegenerateLines(solution, width, height);
            if (!best || degenerate < best.degenerate) best = {
                puzzle,
                degenerate
            };
            if (degenerate === 0) return best;
            const fixed = solution.slice();
            if (!reduceDegenerateLines(fixed, width, height, rng)) return best;
            solution = fixed;
            continue;
        }
        const other = counted.solutions[1];
        const diffs = [];
        for(let i = 0; i < solution.length; i++)if (other[i] !== solution[i]) diffs.push(i);
        if (diffs.length === 0) break;
        const flip = diffs[Math.floor(rng() * diffs.length) % diffs.length];
        const next = solution.slice();
        next[flip] = next[flip] ? 0 : 1;
        solution = next;
    }
    return best;
}
function buildPuzzle(width, height, difficulty, seed, solution) {
    const { rowClues, colClues } = computeClues(solution, width, height);
    return {
        id: `${difficulty}-${width}x${height}-${seed}`,
        width,
        height,
        solution,
        rowClues,
        colClues,
        difficulty,
        seed,
        source: seed.startsWith('daily-') ? 'daily' : 'generated'
    };
}
function attemptGenerate(options) {
    const { width, height, difficulty, seed } = options;
    const t0 = clock();
    const deadline = t0 + options.timeBudgetMs;
    const maxAttempts = isDifficultyReachable(difficulty, width, height) ? options.maxAttempts : Math.min(options.maxAttempts, 12);
    let bestFallback = null;
    let bestMatch = null;
    let cleanDeadline = Number.POSITIVE_INFINITY;
    const degenerateCap = DEGENERATE_LINE_CAP[difficulty];
    let attempts = 0;
    let reason = null;
    for(let attempt = 1; attempt <= maxAttempts; attempt++){
        attempts = attempt;
        const remaining = deadline - clock();
        if (remaining <= 0) {
            reason = 'timeout';
            break;
        }
        if (bestMatch && clock() >= cleanDeadline) break;
        const candidateSeed = `${seed}-${attempt}`;
        const initial = generatePattern(width, height, difficulty, candidateSeed);
        if (!isInteresting(initial, width, height)) continue;
        reduceDegenerateLines(initial, width, height, createRng(`${candidateSeed}:degenerate`));
        const repaired = repairToUnique(width, height, difficulty, candidateSeed, initial, createRng(`${candidateSeed}:repair`), deadline, remaining);
        if (!repaired) continue;
        const degenerate = repaired.degenerate;
        if (!isInteresting(repaired.puzzle.solution, width, height)) continue;
        const analysis = analyzePuzzle(repaired.puzzle, {
            nodeLimit: 30_000,
            timeLimitMs: Math.max(20, Math.min(remaining, remaining * 0.6, 240)),
            assumeUnique: true
        });
        if (analysis.metrics.truncated || analysis.unique !== true) continue;
        const puzzle = {
            ...repaired.puzzle,
            seed,
            id: `${difficulty}-${width}x${height}-${seed}`
        };
        if (analysis.difficulty === difficulty) {
            if (!bestMatch || degenerate < bestMatch.degenerate) {
                bestMatch = {
                    puzzle,
                    score: analysis.score,
                    metrics: analysis.metrics,
                    degenerate
                };
            }
            if (degenerate <= degenerateCap) break;
            if (cleanDeadline === Number.POSITIVE_INFINITY) {
                const extra = Math.min(250, remaining - CLEAN_SEARCH_MARGIN_MS);
                if (extra < 30) break;
                cleanDeadline = clock() + extra;
            }
            continue;
        }
        if (!bestFallback || analysis.score < bestFallback.score || analysis.score === bestFallback.score && degenerate < bestFallback.degenerate) {
            bestFallback = {
                puzzle,
                score: analysis.score,
                metrics: analysis.metrics,
                assessed: analysis.difficulty,
                degenerate
            };
        }
    }
    if (bestMatch) {
        return {
            puzzle: bestMatch.puzzle,
            matched: true,
            attempts,
            unique: true,
            difficulty,
            score: bestMatch.score,
            metrics: bestMatch.metrics,
            reason: null
        };
    }
    if (!reason) reason = 'attempts';
    if (bestFallback) {
        return {
            puzzle: bestFallback.puzzle,
            matched: false,
            attempts,
            unique: true,
            difficulty: bestFallback.assessed,
            score: bestFallback.score,
            metrics: bestFallback.metrics,
            reason
        };
    }
    const solution = fallbackPattern(width, height);
    const puzzle = buildPuzzle(width, height, difficulty, `${seed}-fallback`, solution);
    return {
        puzzle,
        matched: false,
        attempts,
        unique: true,
        difficulty: 'easy',
        score: 0,
        metrics: {
            guesses: 0,
            failedGuesses: 0,
            solutionDepth: 0,
            propagationRounds: 0,
            deducedCells: 0,
            nodes: 0,
            fillRatio: 0.5,
            maxClue: width,
            clueCount: 0,
            longCrossings: 0,
            timeMs: 0,
            truncated: false
        },
        reason: 'fallback'
    };
}
export function generatePuzzle(options) {
    const t0 = clock();
    const timeBudgetMs = options.timeBudgetMs ?? defaultTimeBudget(options.width, options.height, options.difficulty);
    const maxAttempts = options.maxAttempts ?? defaultMaxAttempts(options.difficulty);
    const allowDowngrade = options.allowDowngrade !== false;
    const allowResize = options.allowResize === true;
    let width = options.width;
    let height = options.height;
    const difficulty = options.difficulty;
    let result = attemptGenerate({
        width,
        height,
        difficulty,
        seed: options.seed,
        timeBudgetMs,
        maxAttempts
    });
    let downgrade = null;
    let notice;
    if (!result.matched && allowDowngrade && allowResize) {
        downgrade = result.reason ?? 'attempts';
        const order = [
            'easy',
            'medium',
            'hard',
            'expert'
        ];
        const idx = order.indexOf(difficulty);
        if (idx > 0) {
            const easier = order[idx - 1];
            const size = boardSideFor(easier);
            const third = attemptGenerate({
                width: size,
                height: size,
                difficulty: easier,
                seed: `${options.seed}-easier`,
                timeBudgetMs,
                maxAttempts: defaultMaxAttempts(easier)
            });
            if (third.matched) {
                result = {
                    ...third,
                    matched: false
                };
                width = size;
                height = size;
                notice = `未能生成符合「${DIFFICULTY_META[options.difficulty].label}」的题目，已降级为「${DIFFICULTY_META[easier].label}」（${size}×${size}）`;
            } else if (third.score > result.score) {
                result = third;
                width = size;
                height = size;
            }
        }
    }
    if (!result.matched && !notice) {
        const requested = DIFFICULTY_META[options.difficulty].label;
        notice = result.difficulty === options.difficulty ? '生成条件较苛刻，已回退到最接近的题目（仍保证唯一解）' : `未能在 ${width}x${height} 生成「${requested}」难度，实际难度为「${DIFFICULTY_META[result.difficulty].label}」`;
    }
    result.puzzle.score = result.score;
    return finish(result, downgrade, notice, t0);
}
function finish(result, downgrade, notice, t0) {
    return {
        puzzle: result.puzzle,
        matched: result.matched,
        attempts: result.attempts,
        elapsedMs: clock() - t0,
        unique: result.unique,
        difficulty: result.difficulty,
        score: result.score,
        metrics: result.metrics,
        downgrade,
        notice
    };
}
export function safeDifficulty(value) {
    return isDifficulty(value) ? value : 'easy';
}


//# sourceURL=generator.ts