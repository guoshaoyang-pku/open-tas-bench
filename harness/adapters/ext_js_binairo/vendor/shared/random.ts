import { expectToBeDefined } from './expect.ts';

// Deterministic Mulberry32 PRNG shim replacing pure-rand + Date.now()/Math.random()
// for reproducible open-tas-bench runs on lozinsky/binairo.
export class Random {
  #state: number;

  get state(): readonly number[] {
    return [this.#state >>> 0];
  }

  constructor(seed: number) {
    this.#state = seed >>> 0;
  }

  static create() {
    return new this(0);
  }

  static from(state: readonly number[]) {
    return new this(state[0] ?? 0);
  }

  static stable() {
    return new this(0);
  }

  private nextUint32(): number {
    let t = (this.#state = (this.#state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  }

  next(from: number, to: number): number {
    const span = to - from + 1;
    if (span <= 0) return from;
    return from + (this.nextUint32() % span);
  }
}

export function sample<T>(target: readonly T[], random: Random): T {
  return expectToBeDefined(target[random.next(0, target.length - 1)]);
}

export function shuffle<T>(target: readonly T[], random: Random): T[] {
  const items = [...target];
  for (let prevIndex = 0; prevIndex < items.length; prevIndex++) {
    const nextIndex = random.next(prevIndex, items.length - 1);
    const prevItem = expectToBeDefined(items[prevIndex]);
    const nextItem = expectToBeDefined(items[nextIndex]);
    items[prevIndex] = nextItem;
    items[nextIndex] = prevItem;
  }
  return items;
}
