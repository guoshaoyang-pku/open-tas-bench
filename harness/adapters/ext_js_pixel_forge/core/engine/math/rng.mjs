export class Rng {
    state;
    constructor(seed){
        this.state = seed | 0;
    }
    getState() {
        return this.state;
    }
    setState(state) {
        this.state = state | 0;
    }
    nextU32() {
        this.state = this.state + 0x6d2b79f5 | 0;
        let t = Math.imul(this.state ^ this.state >>> 15, 1 | this.state);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return (t ^ t >>> 14) >>> 0;
    }
    nextInt(bound) {
        if (bound <= 0) return 0;
        const limit = 4294967296 - 4294967296 % bound;
        let v = this.nextU32();
        while(v >= limit)v = this.nextU32();
        return v % bound;
    }
    nextRange(min, max) {
        return min + this.nextInt(max - min + 1);
    }
    chance(numerator, denominator) {
        return this.nextInt(denominator) < numerator;
    }
    nextSign() {
        return this.nextInt(2) === 0 ? -1 : 1;
    }
}
