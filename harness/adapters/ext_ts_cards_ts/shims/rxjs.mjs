// Minimal headless shim for `rxjs` (only `Observable` type is referenced in protocol.ts).
export class Observable {
  constructor() {
    throw new Error("rxjs Observable is disabled in headless open-tas-bench mode");
  }
}
