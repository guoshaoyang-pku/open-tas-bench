export function createRng(seed) {
    let s = seed >>> 0;
    return function() {
        s += 0x6D2B79F5;
        let t = s;
        t = Math.imul(t ^ t >>> 15, t | 1);
        t ^= t + Math.imul(t ^ t >>> 7, t | 61);
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
export function nextInt(rng, min, max) {
    return min + Math.floor(rng() * (max - min + 1));
}
export function pick(rng, items) {
    return items[Math.floor(rng() * items.length)];
}
export function shuffle(rng, items) {
    const result = [
        ...items
    ];
    for(let i = result.length - 1; i > 0; i--){
        const j = Math.floor(rng() * (i + 1));
        [result[i], result[j]] = [
            result[j],
            result[i]
        ];
    }
    return result;
}
