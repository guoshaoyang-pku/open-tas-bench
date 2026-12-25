# Upstream Metadata: `ext_js_multiminesweeper`

- **Repository**: `https://github.com/Napero/multiminesweeper`
- **Commit SHA**: `2fcc0134855f819a0632bc2f833cf96050dc4537` (`2fcc013485`)
- **License**: MIT (stated in `README.md`; no standalone `LICENSE` file in upstream repo)
- **Language / Engine**: TypeScript (pure engine in `src/engine/`, zero runtime dependencies, transpiled to ES2022 `.mjs` in `core/` via `typescript@5.4.5`)
- **Batch 47 Smoke Status**: `PASS_CORE` (1 test file, 56/56 tests passed)
- **Determinism**: Uses upstream Mulberry32 PRNG (`src/engine/rng.ts`) with explicit integer seeds. Zero `Math.random()` calls in engine.
- **Metric**: `safe_cells_opened (higher_is_better)` — number of safe cells (`mineCount === 0`) opened before winning or hitting a mine.
- **Agents**:
  - `baseline_single_cell`: single-cell local deduction + naive local-risk/seeded-PRNG guess.
  - `tas_exact_csp_solver`: strictly fair-observation solver using interval bounds propagation, pairwise subset/extremal-difference elimination, global mine-count deduction, exact connected-component CSP backtracking, and probability-guided tie-breaking. Never peeks at hidden `cell.mineCount`.
