# Upstream Source: `komeilmehranfar/sudoku-core`

- **Repository**: https://github.com/komeilmehranfar/sudoku-core
- **Commit SHA**: `7fe225d076f2fa8c5b019362aa7e91e318d114fe`
- **Version**: `4.1.1`
- **License**: MIT (`upstream/LICENSE`)
- **Runtime Dependencies**: Zero
- **Screening Verdict**: `PASS_CORE` (Batch 41 #7)

## Bundle Reproduction

Built on `pro5kvrdma2` (Node.js v22.24.0) from the exact commit above:

```bash
npx --yes esbuild src/index.ts --bundle --format=esm --target=es2020 --outfile=upstream/sudoku-core.mjs
```

No upstream source files were modified.

## Benchmark Design

- **Difficulty tiers**: Hard (`L6`), Expert (`L7`), Master (`L8`)
- **Deterministic seeds**: `42`, `99` (6 unique puzzles total, verified via `isUniqueSolution`)
- **Baseline policy (`baseline_greedy_singles`)**: Deterministic row-major naked-single & hidden-single placer (no advanced human-logic techniques, no backtracking). Records honest `solved: false` / `is_cleared: false` if it stalls before completing all 81 cells.
- **TAS policy (`tas_logic_optimal_backtrack_free`)**: Extracts the exact backtracking-free placement sequence from `sudoku-core`'s 31-technique human-logic solver (`solve(board)`), placing every empty cell exactly once (`frames_or_moves === empty_cells`, zero guesses, zero undos, zero backtracks).
- **Double-run & Solution Verification**: Regenerates each puzzle from scratch, replays every action enforcing cell legality (no overwriting givens, no row/col/box conflicts), validates full Sudoku board invariants (and uniqueness match for clears), and verifies identical SHA-256 `determinism_hash`, `actions_sha256`, `final_score`, `frames_or_moves`, `solved`, and `is_cleared` across two independent runs.
