const TILE_CHARS = {
    '.': 'ground',
    '#': 'path',
    B: 'build',
    S: 'spawn',
    C: 'core',
    x: 'decor'
};
export function parseLayout(ascii) {
    return ascii.trim().split('\n').map((line)=>[
            ...line.trim()
        ].map((ch)=>{
            const tile = TILE_CHARS[ch];
            if (!tile) throw new Error(`Unknown layout char '${ch}'`);
            return tile;
        }));
}
export function g(enemyId, count, interval, delay, pathIndex) {
    return {
        enemyId,
        count,
        interval,
        delay,
        pathIndex
    };
}
