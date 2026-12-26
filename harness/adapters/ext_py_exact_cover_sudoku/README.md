# `ext_py_exact_cover_sudoku`

Adapter for [`nstagman/exact_cover_sudoku`](https://github.com/nstagman/exact_cover_sudoku) (MIT License, commit `d62e4ce4938acb471117f95507a81dcd2240f9e0`, Batch 64 `PASS_CORE`).

## Upstream Files
- `UPSTREAM_LICENSE`: verbatim copy of upstream `LICENSE.md` (MIT).
- `upstream_python/dlinks_matrix.py`: verbatim copy of upstream toroidal Dancing Links matrix (`DL_Matrix`, `Node`).
- `upstream_python/sudoku_solve.py`: verbatim copy of upstream Sudoku exact-cover encoder and `solve_puzzle()`.

## Policies Compared
- `baseline` (`baseline_naive_backtrack_b2500`): bounded naive row-major backtracking with no MRV or constraint propagation (2,500-node budget).
- `tas_algx_exact_cover` (`tas_upstream_algx_dlx`): upstream Algorithm X Dancing Links exact-cover solver (cross-checked against unmodified `upstream_sudoku.solve_puzzle()`).

## Metric & Verification
- Primary metric: `search_nodes` (`higher_is_better: false`).
- `frames_or_moves`: count of emitted `P:row,col=val` placement actions.
- 8 deterministic puzzles (6× 9×9 from easy to 17-clue minimal & AI Escargot, plus 2× 16×16 including upstream `solve_16()`), producing 16 double-run verified replay JSONs with `sha256:`-prefixed `determinism_hash`, `actions_sha256`, and `state_sha256`.
