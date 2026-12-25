import { UNKNOWN, FILLED, EMPTY } from './types.mjs';
const clock = ()=>typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
export function createLineWorkspace(maxLen) {
    const mMax = Math.floor((maxLen + 1) / 2);
    const stride = mMax + 1;
    const size = (maxLen + 1) * stride;
    return {
        maxLen,
        stride,
        suffix: new Uint8Array(size),
        reach: new Uint8Array(size),
        start: new Uint8Array(size),
        out: new Uint8Array(maxLen),
        whitePrefix: new Int32Array(maxLen + 1),
        clue: new Int32Array(Math.max(1, mMax)),
        diff: new Int32Array(maxLen + 1),
        whiteDiff: new Int32Array(maxLen + 1)
    };
}
export function solveLine(clues, line, len, ws) {
    const out = ws.out;
    let m = 0;
    for(let i = 0; i < clues.length; i++){
        const c = clues[i];
        if (c > 0) ws.clue[m++] = c;
    }
    if (m === 0) {
        let determined = 0;
        for(let i = 0; i < len; i++){
            if (line[i] === FILLED) return {
                contradiction: true,
                determined: 0
            };
            out[i] = EMPTY;
            determined++;
        }
        return {
            contradiction: false,
            determined
        };
    }
    const stride = ws.stride;
    if (m > stride - 1 || len > ws.maxLen) {
        return {
            contradiction: true,
            determined: 0
        };
    }
    let sum = 0;
    for(let j = 0; j < m; j++)sum += ws.clue[j];
    if (sum + (m - 1) > len) return {
        contradiction: true,
        determined: 0
    };
    const suffix = ws.suffix;
    const reach = ws.reach;
    const start = ws.start;
    const whitePrefix = ws.whitePrefix;
    whitePrefix[0] = 0;
    for(let i = 0; i < len; i++)whitePrefix[i + 1] = whitePrefix[i] + (line[i] === EMPTY ? 1 : 0);
    const cells = (len + 1) * stride;
    suffix.fill(0, 0, cells);
    reach.fill(0, 0, cells);
    start.fill(0, 0, cells);
    for(let j = 0; j <= m; j++)suffix[len * stride + j] = j === m ? 1 : 0;
    for(let i = len - 1; i >= 0; i--){
        const rowOff = i * stride;
        const nextOff = (i + 1) * stride;
        const canBeWhite = line[i] !== FILLED;
        for(let j = 0; j <= m; j++){
            let ok = 0;
            if (canBeWhite && suffix[nextOff + j]) {
                ok = 1;
            } else if (j < m) {
                const blockLen = ws.clue[j];
                const end = i + blockLen;
                if (end <= len && whitePrefix[end] - whitePrefix[i] === 0 && (end === len || line[end] !== FILLED)) {
                    const ni = end === len ? len : end + 1;
                    if (suffix[ni * stride + j + 1]) ok = 1;
                }
            }
            suffix[rowOff + j] = ok;
        }
    }
    if (!suffix[0]) return {
        contradiction: true,
        determined: 0
    };
    reach[0] = 1;
    for(let i = 0; i < len; i++){
        const rowOff = i * stride;
        const nextOff = (i + 1) * stride;
        const canBeWhite = line[i] !== FILLED;
        for(let j = 0; j <= m; j++){
            if (!reach[rowOff + j]) continue;
            if (canBeWhite) reach[nextOff + j] = 1;
            if (j < m) {
                const blockLen = ws.clue[j];
                const end = i + blockLen;
                if (end <= len && whitePrefix[end] - whitePrefix[i] === 0 && (end === len || line[end] !== FILLED)) {
                    start[rowOff + j] = 1;
                    const ni = end === len ? len : end + 1;
                    reach[ni * stride + j + 1] = 1;
                }
            }
        }
    }
    const fillDiff = ws.diff;
    const whiteDiff = ws.whiteDiff;
    fillDiff.fill(0, 0, len + 1);
    whiteDiff.fill(0, 0, len + 1);
    for(let s = 0; s < len; s++){
        const rowOff = s * stride;
        for(let j = 0; j < m; j++){
            if (!start[rowOff + j]) continue;
            const end = s + ws.clue[j];
            const ni = end === len ? len : end + 1;
            if (!suffix[ni * stride + j + 1]) continue;
            fillDiff[s]++;
            fillDiff[end]--;
            if (end < len) {
                whiteDiff[end]++;
                whiteDiff[end + 1]--;
            }
        }
    }
    let determined = 0;
    let fillCover = 0;
    let whiteCover = 0;
    for(let i = 0; i < len; i++){
        fillCover += fillDiff[i];
        whiteCover += whiteDiff[i];
        const known = line[i];
        if (known !== UNKNOWN) {
            out[i] = known;
            continue;
        }
        const rowOff = i * stride;
        const nextOff = (i + 1) * stride;
        const canFill = fillCover > 0 ? 1 : 0;
        let canEmpty = whiteCover > 0 ? 1 : 0;
        for(let j = 0; j <= m; j++){
            if (reach[rowOff + j] && suffix[nextOff + j]) {
                canEmpty = 1;
                break;
            }
        }
        if (canFill && canEmpty) {
            out[i] = UNKNOWN;
        } else if (canFill) {
            out[i] = FILLED;
            determined++;
        } else if (canEmpty) {
            out[i] = EMPTY;
            determined++;
        } else {
            return {
                contradiction: true,
                determined: 0
            };
        }
    }
    return {
        contradiction: false,
        determined
    };
}
export function createSolverContext(puzzle) {
    const maxLen = Math.max(puzzle.width, puzzle.height);
    return {
        width: puzzle.width,
        height: puzzle.height,
        rowClues: puzzle.rowClues,
        colClues: puzzle.colClues,
        ws: createLineWorkspace(maxLen),
        line: new Uint8Array(maxLen),
        trail: [],
        log: null,
        record: null,
        stats: {
            rounds: 0,
            deduced: 0
        }
    };
}
export function resetStats(ctx) {
    ctx.stats.rounds = 0;
    ctx.stats.deduced = 0;
}
export function revert(board, ctx, mark) {
    const trail = ctx.trail;
    for(let i = trail.length - 1; i >= mark; i--)board[trail[i]] = UNKNOWN;
    trail.length = mark;
}
export function propagateRound(ctx, board, stats) {
    const { width, height, ws, line, trail, log, record } = ctx;
    stats.rounds++;
    let changed = false;
    for(let y = 0; y < height; y++){
        const off = y * width;
        for(let x = 0; x < width; x++)line[x] = board[off + x];
        const clues = ctx.rowClues[y];
        const res = solveLine(clues, line, width, ws);
        if (res.contradiction) return {
            kind: 'contradiction',
            axis: 'row',
            line: y,
            clues
        };
        const out = ws.out;
        for(let x = 0; x < width; x++){
            const value = out[x];
            if (value !== UNKNOWN && board[off + x] === UNKNOWN) {
                board[off + x] = value;
                trail.push(off + x);
                if (log) log.push(off + x, value);
                if (record) record(off + x, value, 'row', y, clues);
                stats.deduced++;
                changed = true;
            }
        }
    }
    for(let x = 0; x < width; x++){
        for(let y = 0; y < height; y++)line[y] = board[y * width + x];
        const clues = ctx.colClues[x];
        const res = solveLine(clues, line, height, ws);
        if (res.contradiction) return {
            kind: 'contradiction',
            axis: 'col',
            line: x,
            clues
        };
        const out = ws.out;
        for(let y = 0; y < height; y++){
            const value = out[y];
            if (value !== UNKNOWN && board[y * width + x] === UNKNOWN) {
                board[y * width + x] = value;
                trail.push(y * width + x);
                if (log) log.push(y * width + x, value);
                if (record) record(y * width + x, value, 'col', x, clues);
                stats.deduced++;
                changed = true;
            }
        }
    }
    return changed ? {
        kind: 'changed'
    } : {
        kind: 'stable'
    };
}
export function propagate(ctx, board, stats) {
    const s = stats ?? ctx.stats;
    for(;;){
        const round = propagateRound(ctx, board, s);
        if (round.kind === 'contradiction') return false;
        if (round.kind === 'stable') return true;
    }
}
function firstUnknown(board) {
    for(let i = 0; i < board.length; i++)if (board[i] === UNKNOWN) return i;
    return -1;
}
export function chooseBranchCell(ctx, board) {
    const { width, height } = ctx;
    let bestLine = -1;
    let bestCount = Number.MAX_SAFE_INTEGER;
    let bestIsRow = true;
    for(let y = 0; y < height; y++){
        const off = y * width;
        let count = 0;
        for(let x = 0; x < width; x++)if (board[off + x] === UNKNOWN) count++;
        if (count > 0 && count < bestCount) {
            bestCount = count;
            bestLine = y;
            bestIsRow = true;
            if (count === 1) break;
        }
    }
    if (bestCount > 1) {
        for(let x = 0; x < width; x++){
            let count = 0;
            for(let y = 0; y < height; y++)if (board[y * width + x] === UNKNOWN) count++;
            if (count > 0 && count < bestCount) {
                bestCount = count;
                bestLine = x;
                bestIsRow = false;
                if (count === 1) break;
            }
        }
    }
    if (bestLine < 0) return firstUnknown(board);
    if (bestIsRow) {
        const off = bestLine * width;
        for(let x = 0; x < width; x++)if (board[off + x] === UNKNOWN) return off + x;
    } else {
        for(let y = 0; y < height; y++)if (board[y * width + bestLine] === UNKNOWN) return y * width + bestLine;
    }
    return firstUnknown(board);
}
export function createLimits(opts = {}) {
    return {
        nodeLimit: opts.nodeLimit ?? 60_000,
        deadline: clock() + (opts.timeLimitMs ?? 1_000),
        nodes: 0,
        timedOut: false,
        nodeLimitHit: false
    };
}
function budgetExceeded(limits) {
    if (limits.timedOut || limits.nodeLimitHit) return true;
    if (limits.nodes >= limits.nodeLimit) {
        limits.nodeLimitHit = true;
        return true;
    }
    if ((limits.nodes & 127) === 0 && clock() > limits.deadline) {
        limits.timedOut = true;
        return true;
    }
    return false;
}
function emptyStats() {
    return {
        guesses: 0,
        failedGuesses: 0,
        solutionDepth: 0,
        maxDepth: 0,
        rounds: 0,
        deduced: 0,
        nodes: 0,
        truncated: false
    };
}
export function solveFirst(ctx, board, limits, trace) {
    const stats = emptyStats();
    resetStats(ctx);
    let cancelled = false;
    const limited = ()=>trace?.truncated === true;
    const dfs = (depth)=>{
        if (trace?.signal?.aborted) {
            cancelled = true;
            stats.truncated = true;
            return null;
        }
        if (budgetExceeded(limits)) {
            stats.truncated = true;
            return null;
        }
        limits.nodes++;
        stats.nodes++;
        if (depth > stats.maxDepth) stats.maxDepth = depth;
        const mark = ctx.trail.length;
        for(;;){
            const roundCells = trace && !limited() ? [] : null;
            if (roundCells) {
                let reasonBudget = MAX_REASONS_PER_STEP;
                ctx.record = (index, value, axis, line, clues)=>{
                    roundCells.push({
                        index,
                        state: value === FILLED ? 'filled' : 'marked',
                        reason: reasonBudget-- > 0 ? reasonForCell(ctx.width, axis, line, clues, index, value) : undefined
                    });
                };
            }
            const round = propagateRound(ctx, board, ctx.stats);
            ctx.record = null;
            if (round.kind === 'contradiction') {
                if (trace) {
                    trace.push({
                        type: 'contradiction',
                        depth,
                        description: `第 ${round.line + 1} ${round.axis === 'row' ? '行' : '列'}线索 [${round.clues.join(' ')}] 与已知格冲突，此路不通`
                    });
                }
                revert(board, ctx, mark);
                return null;
            }
            if (roundCells && roundCells.length > 0) {
                trace.push({
                    type: 'propagate',
                    depth,
                    cells: roundCells,
                    description: `第 ${ctx.stats.rounds} 轮行列推理：新确定 ${roundCells.length} 格（${describeCells(roundCells)}）`
                });
            }
            if (round.kind === 'stable') break;
        }
        if (ctx.stats.rounds > stats.rounds) stats.rounds = ctx.stats.rounds;
        if (ctx.stats.deduced > stats.deduced) stats.deduced = ctx.stats.deduced;
        const idx = firstUnknown(board);
        if (idx === -1) {
            const solution = new Uint8Array(board.length);
            for(let i = 0; i < board.length; i++)solution[i] = board[i] === FILLED ? 1 : 0;
            stats.solutionDepth = depth;
            trace?.push({
                type: 'done',
                depth,
                description: '所有格子都已确定，得到一个完整解'
            });
            revert(board, ctx, mark);
            return solution;
        }
        const cell = chooseBranchCell(ctx, board);
        for (const value of [
            FILLED,
            EMPTY
        ]){
            const pos = positionText(ctx.width, cell, value);
            board[cell] = value;
            ctx.trail.push(cell);
            stats.guesses++;
            trace?.push({
                type: 'assume',
                depth: depth + 1,
                cells: [
                    {
                        index: cell,
                        state: value === FILLED ? 'filled' : 'marked',
                        reason: `线索推不动了，假设它为${value === FILLED ? '黑' : '白'}`
                    }
                ],
                description: `推理停滞，尝试假设：${pos}`
            });
            const found = dfs(depth + 1);
            revert(board, ctx, mark);
            if (found) return found;
            if (!stats.truncated) {
                stats.failedGuesses++;
                trace?.push({
                    type: 'backtrack',
                    depth: depth + 1,
                    description: `假设「${pos}」导致矛盾，回退并换一种试法`
                });
            } else {
                return null;
            }
        }
        return null;
    };
    const solution = dfs(0);
    return {
        solution,
        stats,
        cancelled
    };
}
export function countSolutions(ctx, board, maxSolutions, limits) {
    const solutions = [];
    let truncated = false;
    const dfs = (depth)=>{
        if (solutions.length >= maxSolutions) return;
        if (budgetExceeded(limits)) {
            truncated = true;
            return;
        }
        limits.nodes++;
        const mark = ctx.trail.length;
        if (!propagate(ctx, board)) {
            revert(board, ctx, mark);
            return;
        }
        const idx = firstUnknown(board);
        if (idx === -1) {
            const solution = new Uint8Array(board.length);
            for(let i = 0; i < board.length; i++)solution[i] = board[i] === FILLED ? 1 : 0;
            solutions.push(solution);
            revert(board, ctx, mark);
            return;
        }
        if (depth >= 96) {
            truncated = true;
            revert(board, ctx, mark);
            return;
        }
        const cell = chooseBranchCell(ctx, board);
        for (const value of [
            FILLED,
            EMPTY
        ]){
            board[cell] = value;
            ctx.trail.push(cell);
            dfs(depth + 1);
            revert(board, ctx, mark);
            if (solutions.length >= maxSolutions || truncated) return;
        }
    };
    dfs(0);
    return {
        count: solutions.length,
        solutions,
        truncated
    };
}
export function createBoard(size) {
    return new Uint8Array(size);
}
export function computeHint(puzzle, playerBoard) {
    const ctx = createSolverContext(puzzle);
    const board = createBoard(puzzle.width * puzzle.height);
    const log = [];
    ctx.log = log;
    const ok = propagate(ctx, board, {
        rounds: 0,
        deduced: 0
    });
    ctx.log = null;
    if (ok) {
        for(let i = 0; i < log.length; i += 2){
            const index = log[i];
            const value = log[i + 1];
            const current = playerBoard[index];
            const satisfied = value === FILLED ? current === FILLED : current === EMPTY;
            if (!satisfied) return {
                index,
                value,
                isGuess: false
            };
        }
    }
    const cell = chooseBranchCell(ctx, board);
    if (cell < 0) return null;
    const value = puzzle.solution[cell] ? FILLED : EMPTY;
    return {
        index: cell,
        value,
        isGuess: true
    };
}
export const DEFAULT_SOLVE_TIME_LIMIT_MS = 10_000;
export const DEFAULT_SOLVE_NODE_LIMIT = 400_000;
export const DEFAULT_MAX_SOLUTIONS = 10;
export const DEFAULT_MAX_STEPS = 800;
const MAX_REASONS_PER_STEP = 300;
export const MAX_TRACE_CELLS = 150_000;
export function createTrace(maxSteps, signal, maxCells = MAX_TRACE_CELLS) {
    const steps = [];
    const trace = {
        steps,
        maxSteps,
        maxCells,
        cellCount: 0,
        truncated: false,
        signal,
        push (step) {
            if (steps.length >= maxSteps) {
                trace.truncated = true;
                return;
            }
            const cells = step.cells?.length ?? 0;
            if (trace.cellCount > 0 && trace.cellCount + cells > maxCells) {
                trace.truncated = true;
                return;
            }
            trace.cellCount += cells;
            steps.push(step);
        }
    };
    return trace;
}
function reasonForCell(width, axis, line, clues, index, value) {
    const kind = value === FILLED ? '黑' : '白';
    const clueText = `[${clues.join(' ')}]`;
    if (axis === 'row') return `第 ${line + 1} 行线索 ${clueText} ⇒ 第 ${index % width + 1} 格必为${kind}`;
    return `第 ${line + 1} 列线索 ${clueText} ⇒ 第 ${Math.floor(index / width) + 1} 格必为${kind}`;
}
function positionText(width, index, value) {
    return `第 ${Math.floor(index / width) + 1} 行第 ${index % width + 1} 格为${value === FILLED ? '黑' : '白'}`;
}
function describeCells(cells) {
    let filled = 0;
    for (const cell of cells)if (cell.state === 'filled') filled++;
    const empty = cells.length - filled;
    if (empty === 0) return `全部为黑`;
    if (filled === 0) return `全部为白`;
    return `${filled} 格为黑、${empty} 格为白`;
}
export function solvePuzzle(request, options = {}) {
    const t0 = clock();
    const { width, height } = request;
    const size = width * height;
    const maxSolutions = Math.max(2, options.maxSolutions ?? DEFAULT_MAX_SOLUTIONS);
    const timeLimitMs = options.timeLimitMs ?? DEFAULT_SOLVE_TIME_LIMIT_MS;
    const nodeLimit = options.nodeLimit ?? DEFAULT_SOLVE_NODE_LIMIT;
    const recordSteps = options.recordSteps !== false;
    const puzzle = {
        id: 'solver',
        width,
        height,
        solution: new Uint8Array(size),
        rowClues: request.rowClues,
        colClues: request.colClues,
        difficulty: 'medium',
        seed: 'solver'
    };
    const trace = recordSteps ? createTrace(options.maxSteps ?? DEFAULT_MAX_STEPS, options.signal) : null;
    const limits = createLimits({
        nodeLimit,
        timeLimitMs
    });
    const first = solveFirst(createSolverContext(puzzle), createBoard(size), limits, trace);
    const base = ()=>({
            steps: trace?.steps ?? [],
            stepsTruncated: trace?.truncated ?? false,
            stats: {
                propagationRounds: first.stats.rounds,
                backtrackCount: first.stats.guesses,
                elapsedMs: Math.round(clock() - t0)
            },
            details: {
                nodes: first.stats.nodes,
                failedGuesses: first.stats.failedGuesses,
                deducedCells: first.stats.deduced,
                maxDepth: first.stats.maxDepth
            }
        });
    if (first.cancelled || options.signal?.aborted) {
        return {
            ...base(),
            status: 'timeout',
            cancelled: true
        };
    }
    if (!first.solution) {
        if (first.stats.truncated) {
            return {
                ...base(),
                status: limits.timedOut ? 'timeout' : 'unknown'
            };
        }
        const atRoot = trace?.steps.filter((s)=>s.type === 'contradiction' && s.depth === 0);
        const anyContradiction = trace?.steps.find((s)=>s.type === 'contradiction');
        const best = atRoot && atRoot.length > 0 ? atRoot[atRoot.length - 1] : anyContradiction;
        return {
            ...base(),
            status: 'none',
            contradiction: best?.description
        };
    }
    if (first.stats.guesses === 0) {
        return {
            ...base(),
            status: 'unique',
            solution: first.solution,
            solutionCount: 1,
            solutionCountCapped: false
        };
    }
    const remaining = Math.max(1, timeLimitMs - (clock() - t0));
    const counted = countSolutions(createSolverContext(puzzle), createBoard(size), maxSolutions, createLimits({
        nodeLimit,
        timeLimitMs: remaining
    }));
    if (counted.truncated) {
        if (counted.count >= 2) {
            return {
                ...base(),
                status: 'multiple',
                solution: counted.solutions[0],
                alternativeSolution: counted.solutions[1],
                solutionCount: counted.count,
                solutionCountCapped: true
            };
        }
        return {
            ...base(),
            status: 'unknown',
            solution: first.solution,
            solutionCount: counted.count || undefined
        };
    }
    if (counted.count <= 1) {
        return {
            ...base(),
            status: counted.count === 1 ? 'unique' : 'none',
            solution: counted.solutions[0],
            solutionCount: counted.count,
            solutionCountCapped: false
        };
    }
    return {
        ...base(),
        status: 'multiple',
        solution: counted.solutions[0],
        alternativeSolution: counted.solutions[1],
        solutionCount: counted.count,
        solutionCountCapped: counted.count >= maxSolutions
    };
}


//# sourceURL=solver.ts