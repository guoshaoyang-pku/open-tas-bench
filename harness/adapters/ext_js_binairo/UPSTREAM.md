# Upstream: `lozinsky/binairo`

- **Repository**: https://github.com/lozinsky/binairo
- **Commit SHA**: `556795fe17b432d9103bd89e3857e7f7cfccd58f`
- **License**: MIT (`LICENSE.upstream`, Copyright (c) 2024-present, Pavel Lozinsky)
- **Language**: TypeScript (Node.js v22.24.0 native type-stripping)
- **Genre**: Binairo / Takuzu logic puzzle
- **Batch 53 Smoke Status**: `PASS_WITH_SHIM`

## Vendored Subset & Shims

- Vendored clean headless core from `app/lib/` (`board`, `board-analyzer`, `board-generator`, `board-selectors`, `board-serializer`, `matrix`, `matrix-serializer`) and `app/shared/` (43 `.ts` files; tests, benchmarks, and snapshots excluded).
- Rewrote `~/` path aliases and extensionless relative imports to explicit `.ts` / `/index.ts` ESM specifiers so Node v22.24.0 loads the TypeScript core directly without a bundler or build step.
- Replaced `app/shared/random.ts` (`pure-rand` + `Date.now()` / `Math.random()`) with a deterministic Mulberry32 PRNG shim (`Random`).
- Puzzle generation uses upstream `generateBoard(size, progress, new Random(seed))` frozen into `scenarios.mjs`; final solution validation uses upstream `selectThreeOrMoreIdenticalSequentialCells`, `selectFilledImbalancedLine`, and `selectLineThatIsEqualToOthers`.
