export class Rng {
    a = 0;
    b = 0;
    c = 0;
    d = 0;
    constructor(seed){
        this.seed(seed ?? Math.floor(Math.random() * 2 ** 32));
    }
    seed(seed) {
        let s = seed >>> 0;
        const next = ()=>{
            s = s + 0x9e3779b9 >>> 0;
            let z = s;
            z = Math.imul(z ^ z >>> 16, 0x85ebca6b);
            z = Math.imul(z ^ z >>> 13, 0xc2b2ae35);
            return (z ^ z >>> 16) >>> 0;
        };
        this.a = next();
        this.b = next();
        this.c = next();
        this.d = next();
        for(let i = 0; i < 12; i++)this.random();
    }
    random() {
        const t = (this.a + this.b >>> 0) + this.d >>> 0;
        this.d = this.d + 1 >>> 0;
        this.a = this.b ^ this.b >>> 9;
        this.b = this.c + (this.c << 3) >>> 0;
        this.c = this.c << 21 | this.c >>> 11;
        this.c = this.c + t >>> 0;
        return t / 4294967296;
    }
    uniform(lo, hi) {
        return lo + (hi - lo) * this.random();
    }
    randint(lo, hi) {
        return lo + Math.floor(this.random() * (hi - lo + 1));
    }
    randrange(n) {
        return Math.floor(this.random() * n);
    }
    choice(arr) {
        if (arr.length === 0) throw new Error("choice from an empty list");
        return arr[this.randrange(arr.length)];
    }
    shuffle(arr) {
        for(let i = arr.length - 1; i > 0; i--){
            const j = this.randrange(i + 1);
            const t = arr[i];
            arr[i] = arr[j];
            arr[j] = t;
        }
    }
}
export const fxRandom = {
    uniform: (lo, hi)=>lo + (hi - lo) * Math.random(),
    randrange: (n)=>Math.floor(Math.random() * n),
    choice (arr) {
        return arr[Math.floor(Math.random() * arr.length)];
    }
};
