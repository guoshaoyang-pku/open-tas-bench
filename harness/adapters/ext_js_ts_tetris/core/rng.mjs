export function mulberry32(seed) {
    let a = seed >>> 0;
    return ()=>{
        a = a + 0x6d2b79f5 >>> 0;
        let t = a;
        t = Math.imul(t ^ t >>> 15, t | 1);
        t ^= t + Math.imul(t ^ t >>> 7, t | 61);
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
export function randomSeed() {
    const buf = new Uint32Array(1);
    try {
        crypto.getRandomValues(buf);
        const v = buf[0];
        if (typeof v === 'number') return v >>> 0;
    } catch  {}
    return (Date.now() ^ Math.random() * 0xffffffff >>> 0) >>> 0;
}


//# sourceURL=rng.ts