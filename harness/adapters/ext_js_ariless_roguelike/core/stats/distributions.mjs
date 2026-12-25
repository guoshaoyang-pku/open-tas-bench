const LANCZOS = [
    76.18009172947146,
    -86.50532032941677,
    24.01409824083091,
    -1.231739572450155,
    0.1208650973866179e-2,
    -0.5395239384953e-5
];
export function lnGamma(x) {
    let y = x;
    const tmp = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
    let ser = 1.000000000190015;
    for (const c of LANCZOS)ser += c / ++y;
    return -tmp + Math.log(2.5066282746310005 * ser / x);
}
const ITMAX = 300;
const EPS = 3e-12;
const FPMIN = 1e-300;
function gammaPSeries(a, x) {
    if (x <= 0) return 0;
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for(let n = 0; n < ITMAX; n++){
        ap++;
        del *= x / ap;
        sum += del;
        if (Math.abs(del) < Math.abs(sum) * EPS) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - lnGamma(a));
}
function gammaQContinuedFraction(a, x) {
    let b = x + 1 - a;
    let c = 1 / FPMIN;
    let d = 1 / b;
    let h = d;
    for(let i = 1; i <= ITMAX; i++){
        const an = -i * (i - a);
        b += 2;
        d = an * d + b;
        if (Math.abs(d) < FPMIN) d = FPMIN;
        c = b + an / c;
        if (Math.abs(c) < FPMIN) c = FPMIN;
        d = 1 / d;
        const del = d * c;
        h *= del;
        if (Math.abs(del - 1) < EPS) break;
    }
    return Math.exp(-x + a * Math.log(x) - lnGamma(a)) * h;
}
export function gammaQ(a, x) {
    if (x < 0 || a <= 0) throw new RangeError(`gammaQ: invalid arguments a=${a}, x=${x}`);
    if (x === 0) return 1;
    return x < a + 1 ? 1 - gammaPSeries(a, x) : gammaQContinuedFraction(a, x);
}
export function chiSquarePValue(statistic, df) {
    if (df < 1) throw new RangeError(`chiSquarePValue: df must be >= 1, got ${df}`);
    if (statistic <= 0) return 1;
    return gammaQ(df / 2, statistic / 2);
}
export function erfc(x) {
    if (x === 0) return 1;
    const q = gammaQ(0.5, x * x);
    return x > 0 ? q : 2 - q;
}
export function normalTwoSidedPValue(z) {
    return erfc(Math.abs(z) / Math.SQRT2);
}
export function normalCdf(x) {
    return 0.5 * erfc(-x / Math.SQRT2);
}
export function pValueUniformity(pValues, bins = 10) {
    if (pValues.length === 0) throw new RangeError('pValueUniformity: no p-values given');
    const counts = new Array(bins).fill(0);
    for (const p of pValues){
        const index = Math.min(bins - 1, Math.max(0, Math.floor(p * bins)));
        counts[index]++;
    }
    const expected = pValues.length / bins;
    const statistic = counts.reduce((acc, observed)=>acc + (observed - expected) ** 2 / expected, 0);
    return chiSquarePValue(statistic, bins - 1);
}
