export function computeLineClues(line) {
    const clues = [];
    let run = 0;
    for(let i = 0; i < line.length; i++){
        if (line[i]) {
            run++;
        } else if (run > 0) {
            clues.push(run);
            run = 0;
        }
    }
    if (run > 0) clues.push(run);
    return clues.length > 0 ? clues : [
        0
    ];
}
export function computeClues(solution, width, height) {
    const rowClues = new Array(height);
    const colClues = new Array(width);
    const rowBuf = new Uint8Array(width);
    for(let y = 0; y < height; y++){
        const offset = y * width;
        for(let x = 0; x < width; x++)rowBuf[x] = solution[offset + x] ? 1 : 0;
        rowClues[y] = computeLineClues(rowBuf);
    }
    const colBuf = new Uint8Array(height);
    for(let x = 0; x < width; x++){
        for(let y = 0; y < height; y++)colBuf[y] = solution[y * width + x] ? 1 : 0;
        colClues[x] = computeLineClues(colBuf);
    }
    return {
        rowClues,
        colClues
    };
}
export function clueSum(clues) {
    let sum = 0;
    for (const c of clues)sum += c;
    return sum;
}
export function clueMax(clues) {
    let max = 0;
    for (const c of clues)if (c > max) max = c;
    return max;
}
export function clueCount(clues) {
    let n = 0;
    for (const line of clues){
        if (line.length === 1 && line[0] === 0) continue;
        n += line.length;
    }
    return n;
}
export function cluesEqual(a, b) {
    if (a.length !== b.length) return false;
    for(let i = 0; i < a.length; i++)if (a[i] !== b[i]) return false;
    return true;
}
export function formatClue(clues) {
    return clues.length === 0 || clues.length === 1 && clues[0] === 0 ? '0' : clues.join(' ');
}
export function createPuzzle(params) {
    const { solution, width, height, difficulty, seed, title } = params;
    const { rowClues, colClues } = computeClues(solution, width, height);
    return {
        id: params.id ?? `${difficulty}-${width}x${height}-${seed}`,
        width,
        height,
        solution,
        rowClues,
        colClues,
        difficulty,
        seed,
        title
    };
}


//# sourceURL=clues.ts