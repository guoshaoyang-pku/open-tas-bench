// Deterministic clock shim replacing performance-now inside upstream Solver.ts
export default function now() {
  return 0;
}
