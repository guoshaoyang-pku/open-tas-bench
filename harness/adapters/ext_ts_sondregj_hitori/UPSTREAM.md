# Upstream Metadata — `ext_ts_sondregj_hitori`

- **Repository**: https://github.com/sondregj/hitori
- **Commit SHA**: `c702dab96da7e1a686a516e11f0196c9110ab388` (short: `c702dab96da7`)
- **License**: MIT (`LICENSE.upstream` / `upstream/LICENSE`)
- **Language / Runtime**: TypeScript (`upstream/src/index.ts`), executed on Node.js v22.24.0 with `--experimental-transform-types` and `ts_shim.mjs`
- **Batch 55 Smoke Status**: `PASS_WITH_SHIM`
- **Shim Details**:
  - `upstream/src/` uses extensionless relative TypeScript imports (e.g., `./board`, `./solver`, `.`).
  - `ts_shim.mjs` registers an ESM `resolve` hook via `node:module` `register()` that resolves relative `.ts` and `/index.ts` paths at load time with zero edits to `upstream/src/`.
- **Determinism Audit**:
  - `Math.random`: 1 occurrence in unused `HitoriBoard.random()` helper (never called by adapter)
  - `Date.now` / `performance.now`: 0 occurrences in `upstream/src/`
  - DOM dependencies: 0 occurrences in `upstream/src/`
  - Upstream validator: `HitoriBoard.solved()` / `isSolved()` checks all 3 Hitori rules (unique unshaded per row/col, no orthogonally adjacent black cells, all unshaded cells orthogonally connected).
- **Adapter Scope**:
  - 8 diverse Hitori puzzles across 5×5, 6×6, 7×7, 8×8, and 9×9 (including upstream `5x5`, `staccBoard` 6×6, and commented-out 8×8 & 9×9 test boards)
  - Compares `baseline_local_bt_v1` (upstream `startingTechniques` + row-major local backtracking) vs `tas_cp_mrv_v1` (deterministic constraint propagation: unique-in-line, triplets, sandwiched pairs, pair+single induction, duplicate elimination, orthogonal white forcing, connectivity/cut-vertex pruning + MRV backtracking)
  - Metric: `Nodes Expanded` (`higher_is_better: false`), fixed node budget `25000` per run, zero wall-clock cutoffs
  - Verified with full double-run determinism (`determinism_hash`, `actions_sha256`, `state_sha256`) on `pro5kvrdma2` (`nice -n 10`, zero GPU)
