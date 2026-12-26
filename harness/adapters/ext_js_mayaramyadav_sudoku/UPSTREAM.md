# ext_js_mayaramyadav_sudoku

- **Upstream repo**: `https://github.com/mayaramyadav/sudoku-solver`
- **Commit**: `16f31bc5576a813e9cec154ba0ddd3ff805c0856`
- **License**: MIT (see `LICENSE.upstream`)
- **Language / Engine**: TypeScript (Next.js app with decoupled solver library in `src/lib/solvers/` and `src/lib/sudoku/`)
- **Batch 52 status**: `PASS_WITH_SHIM` (extensionless relative imports shimmed for Node v22)

## Shim & Adapter Notes

1. `upstream_mjs/` is generated directly from upstream `src/lib/{sudoku,solvers}/*.ts` via `build_upstream.mjs` using Node v22 `module.stripTypeScriptTypes(..., { mode: "transform" })` with pure type-only imports removed and extensionless relative imports rewritten to `.mjs`.
2. `constraint-propagation.mjs` additionally exports upstream's internal `propagate`, `propagateWithSteps`, and `getPeers` helpers so `baseline_ac3_naked_singles` can run AC-3 / naked-singles propagation **without** the backtracking fallback.
3. Three deterministic agents are benchmarked across 8 curated Sudoku puzzles (easy, medium, hard, expert including AI Escargot and Arto Inkala 2012):
   - `baseline_ac3_naked_singles`: upstream `propagateWithSteps` only (no backtracking fallback); honestly reports `solved: false`, `extra.solved: false`, `status: "stuck"` when propagation stalls.
   - `mrv_backtracking_v1`: upstream `BacktrackingEngine.solveWithSteps` (MRV heuristic DFS backtracking).
   - `dlx_exact_cover_v1`: upstream `DLXEngine.solveWithSteps` (Knuth's Algorithm X with Dancing Links; deterministic smallest-column selection).
4. **Upstream observation**: `DLXEngine.solveWithSteps` emits `place` steps for all 81 cells (including given clues), so its minimum step count on easy/medium boards is 81, whereas on hard/expert boards it dramatically outperforms MRV backtracking in both steps and runtime.
5. Every replay is double-run verified (`verified_double_run: true`) on `pro5kvrdma2` (Node `v22.24.0`, `nice -n 10`, zero GPU) for identical `determinism_hash`, `actions_sha256`, and `state_sha256`, and independently replayed against a fresh board verifying all givens are preserved and completed boards pass upstream `validateBoard`.
