// Deterministic pure-JS replacement for `seedrandom` (default + `.alea`).
// Uses FNV-1a string hashing into a Mulberry32-derived 32-bit PRNG.
function hashSeed(seed) {
  const s = String(seed ?? "default");
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(seed) {
  let state = hashSeed(seed) || 0x9e3779b9;
  const nextInt32 = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) | 0; // signed 32-bit int matching seedrandom.int32()
  };
  const fn = () => ((nextInt32() >>> 0) / 4294967296);
  fn.int32 = nextInt32;
  fn.quick = fn;
  return fn;
}

function seedrandom(seed) {
  return makeRng(seed);
}
seedrandom.alea = (seed) => makeRng("alea:" + String(seed ?? "default"));

export default seedrandom;
