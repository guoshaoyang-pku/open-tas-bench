// Stripped verbatim from zxj0302/Ludus@7097dc6887 packages/games/src/lights-out/solver.ts
export function solveGF2(A, b) {
    const rows = A.length;
    if (rows === 0) {
        return {
            particular: [],
            nullSpace: [],
            rank: 0,
            nullity: 0,
            rows: 0,
            cols: 0
        };
    }
    const cols = A[0].length;
    if (cols === 0) {
        return {
            particular: [],
            nullSpace: [],
            rank: 0,
            nullity: 0,
            rows,
            cols: 0
        };
    }
    const aug = [];
    for(let i = 0; i < rows; i++){
        aug.push([
            ...A[i],
            b[i]
        ]);
    }
    const pivotCols = new Array(rows).fill(null);
    const isPivotCol = new Array(cols).fill(false);
    let currentRow = 0;
    for(let col = 0; col < cols && currentRow < rows; col++){
        let pivotRow = -1;
        for(let r = currentRow; r < rows; r++){
            if (aug[r][col] === 1) {
                pivotRow = r;
                break;
            }
        }
        if (pivotRow === -1) continue;
        if (pivotRow !== currentRow) {
            const tmp = aug[currentRow];
            aug[currentRow] = aug[pivotRow];
            aug[pivotRow] = tmp;
        }
        pivotCols[currentRow] = col;
        isPivotCol[col] = true;
        for(let r = 0; r < rows; r++){
            if (r !== currentRow && aug[r][col] === 1) {
                xorRow(aug[r], aug[currentRow]);
            }
        }
        currentRow++;
    }
    const rank = currentRow;
    for(let r = rank; r < rows; r++){
        let allZero = true;
        for(let c = 0; c < cols; c++){
            if (aug[r][c] !== 0) {
                allZero = false;
                break;
            }
        }
        if (allZero && aug[r][cols] === 1) {
            return {
                particular: null,
                nullSpace: [],
                rank,
                nullity: cols - rank,
                rows,
                cols
            };
        }
    }
    const particular = new Array(cols).fill(0);
    for(let r = 0; r < rank; r++){
        const pcol = pivotCols[r];
        if (pcol != null) {
            const row = aug[r];
            if (row) particular[pcol] = row[cols];
        }
    }
    const nullity = cols - rank;
    const nullSpace = [];
    if (nullity > 0) {
        const freeCols = [];
        for(let c = 0; c < cols; c++){
            if (!isPivotCol[c]) freeCols.push(c);
        }
        for (const freeCol of freeCols){
            const basisVec = new Array(cols).fill(0);
            basisVec[freeCol] = 1;
            for(let r = rank - 1; r >= 0; r--){
                const pcol = pivotCols[r];
                if (pcol === null || pcol === undefined) continue;
                let sum = 0;
                const row = aug[r];
                for(let c = pcol + 1; c < cols; c++){
                    if (row) sum ^= (row[c] ?? 0) & (basisVec[c] ?? 0);
                }
                basisVec[pcol] = sum;
            }
            nullSpace.push(basisVec);
        }
    }
    return {
        particular,
        nullSpace,
        rank,
        nullity,
        rows,
        cols
    };
}
export function optimalSolution(solution) {
    if (solution.particular === null) return null;
    if (solution.nullity === 0) return solution.particular;
    const n = solution.nullSpace.length;
    const combinations = 1 << n;
    let best = solution.particular;
    let bestWeight = hammingWeight(best);
    for(let mask = 1; mask < combinations; mask++){
        const candidate = [
            ...solution.particular
        ];
        for(let i = 0; i < n; i++){
            if (mask & 1 << i) {
                xorVec(candidate, solution.nullSpace[i]);
            }
        }
        const w = hammingWeight(candidate);
        if (w < bestWeight) {
            best = candidate;
            bestWeight = w;
        }
    }
    return best;
}
export function isInvertible(A) {
    const n = A.length;
    if (n === 0) return true;
    if (A[0].length !== n) return false;
    const b = new Array(n).fill(0);
    const sol = solveGF2(A, b);
    return sol.rank === n;
}
export function hammingWeight(vec) {
    let w = 0;
    for (const v of vec)if (v === 1) w++;
    return w;
}
function xorRow(row, source) {
    for(let i = 0; i < row.length; i++){
        row[i] = (row[i] ?? 0) ^ (source[i] ?? 0);
    }
}
function xorVec(vec, other) {
    for(let i = 0; i < vec.length; i++){
        vec[i] = (vec[i] ?? 0) ^ (other[i] ?? 0);
    }
}
export function buildLightsOutMatrix(n) {
    const N = n * n;
    const A = Array.from({
        length: N
    }, ()=>new Array(N).fill(0));
    for(let r = 0; r < n; r++){
        for(let c = 0; c < n; c++){
            const idx = r * n + c;
            const row = A[idx];
            if (!row) continue;
            row[idx] = 1;
            if (r > 0) row[(r - 1) * n + c] = 1;
            if (r < n - 1) row[(r + 1) * n + c] = 1;
            if (c > 0) row[r * n + (c - 1)] = 1;
            if (c < n - 1) row[r * n + (c + 1)] = 1;
        }
    }
    return A;
}
export function solveGF2WithTrace(A, b) {
    const rows = A.length;
    const steps = [];
    if (rows === 0) {
        const empty = {
            particular: [],
            nullSpace: [],
            rank: 0,
            nullity: 0,
            rows: 0,
            cols: 0
        };
        return {
            ...empty,
            eliminationSteps: steps
        };
    }
    const cols = A[0].length;
    if (cols === 0) {
        const empty = {
            particular: [],
            nullSpace: [],
            rank: 0,
            nullity: 0,
            rows,
            cols: 0
        };
        return {
            ...empty,
            eliminationSteps: steps
        };
    }
    const aug = [];
    for(let i = 0; i < rows; i++){
        aug.push([
            ...A[i],
            b[i]
        ]);
    }
    steps.push({
        step: 0,
        augmentedMatrix: aug.map((r)=>[
                ...r
            ]),
        phase: 'forward',
        pivotRow: -1,
        pivotCol: -1,
        eliminatedRows: [],
        descriptionKey: 'matrix.elimination.desc.initial',
        descriptionParams: {
            rows,
            cols: cols + 1
        }
    });
    const pivotCols = new Array(rows).fill(null);
    const isPivotCol = new Array(cols).fill(false);
    let currentRow = 0;
    let stepNum = 1;
    for(let col = 0; col < cols && currentRow < rows; col++){
        let pivotRow = -1;
        for(let r = currentRow; r < rows; r++){
            if (aug[r][col] === 1) {
                pivotRow = r;
                break;
            }
        }
        if (pivotRow === -1) {
            steps.push({
                step: stepNum++,
                augmentedMatrix: aug.map((r)=>[
                        ...r
                    ]),
                phase: 'forward',
                pivotRow: -1,
                pivotCol: col,
                eliminatedRows: [],
                descriptionKey: 'matrix.elimination.desc.noPivot',
                descriptionParams: {
                    col: col + 1
                }
            });
            continue;
        }
        if (pivotRow !== currentRow) {
            const tmp = aug[currentRow];
            aug[currentRow] = aug[pivotRow];
            aug[pivotRow] = tmp;
        }
        pivotCols[currentRow] = col;
        isPivotCol[col] = true;
        const eliminated = [];
        for(let r = 0; r < rows; r++){
            if (r !== currentRow && aug[r][col] === 1) {
                xorRow(aug[r], aug[currentRow]);
                eliminated.push(r);
            }
        }
        steps.push({
            step: stepNum++,
            augmentedMatrix: aug.map((r)=>[
                    ...r
                ]),
            phase: 'forward',
            pivotRow: currentRow,
            pivotCol: col,
            eliminatedRows: eliminated,
            descriptionKey: eliminated.length > 0 ? 'matrix.elimination.desc.pivotEliminated' : 'matrix.elimination.desc.pivotOnly',
            descriptionParams: eliminated.length > 0 ? {
                row: currentRow + 1,
                col: col + 1,
                elimRows: eliminated.map((i)=>i + 1).join(', ')
            } : {
                row: currentRow + 1,
                col: col + 1
            }
        });
        currentRow++;
    }
    const rank = currentRow;
    const nullity = cols - rank;
    for(let r = rank; r < rows; r++){
        let allZero = true;
        for(let c = 0; c < cols; c++){
            if (aug[r][c] !== 0) {
                allZero = false;
                break;
            }
        }
        if (allZero && aug[r][cols] === 1) {
            steps.push({
                step: stepNum,
                augmentedMatrix: aug.map((r)=>[
                        ...r
                    ]),
                phase: 'done',
                pivotRow: -1,
                pivotCol: -1,
                eliminatedRows: [],
                descriptionKey: 'matrix.elimination.desc.noSolution',
                descriptionParams: {
                    row: r + 1
                }
            });
            const result = {
                particular: null,
                nullSpace: [],
                rank,
                nullity,
                rows,
                cols
            };
            return {
                ...result,
                eliminationSteps: steps
            };
        }
    }
    const particular = new Array(cols).fill(0);
    for(let r = 0; r < rank; r++){
        const pcol = pivotCols[r];
        if (pcol != null) {
            const row = aug[r];
            if (row) particular[pcol] = row[cols];
        }
    }
    const nullSpace = [];
    if (nullity > 0) {
        const freeCols = [];
        for(let c = 0; c < cols; c++){
            if (!isPivotCol[c]) freeCols.push(c);
        }
        for (const freeCol of freeCols){
            const basisVec = new Array(cols).fill(0);
            basisVec[freeCol] = 1;
            for(let r = rank - 1; r >= 0; r--){
                const pcol = pivotCols[r];
                if (pcol === null || pcol === undefined) continue;
                let sum = 0;
                const row = aug[r];
                for(let c = pcol + 1; c < cols; c++){
                    if (row) sum ^= (row[c] ?? 0) & (basisVec[c] ?? 0);
                }
                basisVec[pcol] = sum;
            }
            nullSpace.push(basisVec);
        }
    }
    steps.push({
        step: stepNum,
        augmentedMatrix: aug.map((r)=>[
                ...r
            ]),
        phase: 'done',
        pivotRow: -1,
        pivotCol: -1,
        eliminatedRows: [],
        descriptionKey: nullity === 0 ? 'matrix.elimination.desc.doneUnique' : 'matrix.elimination.desc.doneMultiple',
        descriptionParams: nullity === 0 ? undefined : {
            rank,
            nullity,
            count: 1 << nullity
        }
    });
    return {
        particular,
        nullSpace,
        rank,
        nullity,
        rows,
        cols,
        eliminationSteps: steps
    };
}
export function applyMoveToGrid(grid, n, row, col) {
    const toggle = (r, c)=>{
        if (r >= 0 && r < n && c >= 0 && c < n) {
            const idx = r * n + c;
            grid[idx] = (grid[idx] ?? 0) ^ 1;
        }
    };
    toggle(row, col);
    toggle(row - 1, col);
    toggle(row + 1, col);
    toggle(row, col - 1);
    toggle(row, col + 1);
}


//# sourceURL=lights-out/solver.ts