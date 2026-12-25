export function hashSeed(seed) {
    let h = 1779033703 ^ seed.length;
    for(let i = 0; i < seed.length; i++){
        h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
        h = h << 13 | h >>> 19;
    }
    h = Math.imul(h ^ h >>> 16, 2246822507);
    h = Math.imul(h ^ h >>> 13, 3266489909);
    return (h ^ h >>> 16) >>> 0;
}
export function mulberry32(seed) {
    let a = seed >>> 0;
    return function next() {
        a = a + 0x6d2b79f5 >>> 0;
        let t = a;
        t = Math.imul(t ^ t >>> 15, t | 1);
        t ^= t + Math.imul(t ^ t >>> 7, t | 61);
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
export function createRng(seed) {
    return mulberry32(hashSeed(seed));
}
export function randInt(rng, min, max) {
    return min + Math.floor(rng() * (max - min + 1));
}
export function randFloat(rng, min, max) {
    return min + rng() * (max - min);
}
export function pick(rng, items) {
    return items[Math.floor(rng() * items.length) % items.length];
}
export function chance(rng, probability) {
    return rng() < probability;
}
export function shuffle(rng, items) {
    for(let i = items.length - 1; i > 0; i--){
        const j = Math.floor(rng() * (i + 1));
        [items[i], items[j]] = [
            items[j],
            items[i]
        ];
    }
    return items;
}
export function randomSeed(rng = mulberry32((Date.now() ^ Math.random() * 0xffffffff) >>> 0)) {
    const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
    let out = '';
    for(let i = 0; i < 10; i++)out += alphabet[Math.floor(rng() * alphabet.length) % alphabet.length];
    return out;
}


//# sourceURL=rng.ts