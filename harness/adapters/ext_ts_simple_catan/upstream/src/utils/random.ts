export type Rng = {
  next(): number;
  nextInt(min: number, max: number): number;
  shuffle<T>(arr: ReadonlyArray<T>): T[];
};

function mulberry32(seed: number): () => number {
  let s = seed;
  return function (): number {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRng(seed: number): Rng {
  const rand = mulberry32(seed);

  return {
    next(): number {
      return rand();
    },

    nextInt(min: number, max: number): number {
      return min + Math.floor(rand() * (max - min + 1));
    },

    shuffle<T>(arr: ReadonlyArray<T>): T[] {
      const result = [...arr];
      for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        const temp = result[i]!;
        result[i] = result[j]!;
        result[j] = temp;
      }
      return result;
    },
  };
}
