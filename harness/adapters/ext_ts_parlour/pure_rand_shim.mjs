// Minimal pure-JS deterministic shim for `pure-rand` v7 exports used by
// `@parlour/engine` (`packages/engine/src/rng.ts`).
// Implements xoroshiro128+ (64-bit state stored as 4 int32 words) and
// rejection-sampled unsafeUniformIntDistribution. Zero external dependencies.

const MASK64 = 0xffffffffffffffffn;
const MASK32 = 0xffffffffn;

function rotl64(x, k) {
  return ((x << BigInt(k)) | (x >> BigInt(64 - k))) & MASK64;
}

function splitmix64Next(stateRef) {
  stateRef.z = (stateRef.z + 0x9e3779b97f4a7c15n) & MASK64;
  let z = stateRef.z;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK64;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK64;
  return (z ^ (z >> 31n)) & MASK64;
}

function u64ToState(s0, s1) {
  return [
    Number(BigInt.asIntN(32, s0 & MASK32)),
    Number(BigInt.asIntN(32, (s0 >> 32n) & MASK32)),
    Number(BigInt.asIntN(32, s1 & MASK32)),
    Number(BigInt.asIntN(32, (s1 >> 32n) & MASK32)),
  ];
}

function stateToU64(arr) {
  const s0 =
    (BigInt(arr[0] >>> 0) | (BigInt(arr[1] >>> 0) << 32n)) & MASK64;
  const s1 =
    (BigInt(arr[2] >>> 0) | (BigInt(arr[3] >>> 0) << 32n)) & MASK64;
  return [s0, s1];
}

function createGenerator(s0Init, s1Init) {
  let s0 = s0Init & MASK64;
  let s1 = s1Init & MASK64;

  return {
    getState() {
      return u64ToState(s0, s1);
    },
    unsafeNext() {
      const result = (s0 + s1) & MASK64;
      const t = s1 ^ s0;
      s0 = (rotl64(s0, 24) ^ t ^ ((t << 16n) & MASK64)) & MASK64;
      s1 = rotl64(t, 37);
      // Return upper 32 bits as signed int32 (matching pure-rand xoroshiro128+)
      return Number(BigInt.asIntN(32, (result >> 32n) & MASK32));
    },
    next() {
      const value = this.unsafeNext();
      return [value, this.clone()];
    },
    clone() {
      return createGenerator(s0, s1);
    },
  };
}

export function xoroshiro128plus(seed) {
  const stateRef = { z: BigInt(seed >>> 0) };
  const s0 = splitmix64Next(stateRef);
  const s1 = splitmix64Next(stateRef);
  return createGenerator(s0, s1);
}

xoroshiro128plus.fromState = function fromState(state) {
  if (!Array.isArray(state) || state.length !== 4) {
    throw new Error("xoroshiro128plus.fromState: expected 4-element number[] state");
  }
  const [s0, s1] = stateToU64(state);
  return createGenerator(s0, s1);
};

export function unsafeUniformIntDistribution(from, to, rng) {
  const diff = to - from;
  if (diff <= 0) return from;
  const range = diff + 1;
  // Fast rejection sampling on uint32 range [0, 2^32)
  const maxValid = Math.floor(0x100000000 / range) * range;
  while (true) {
    const v = rng.unsafeNext() >>> 0;
    if (v < maxValid) {
      return from + (v % range);
    }
  }
}
