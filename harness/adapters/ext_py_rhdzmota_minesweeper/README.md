# ext_py_rhdzmota_minesweeper

Deterministic Minesweeper benchmark adapter wrapping `RHDZMOTA/minesweeper` (MIT, commit `fe00ab19a0c26c4ba770dd22145814d9b71f1eb4`).

## Boards (8 deterministic seeded instances)

Each board excludes mines from the 3×3 neighborhood of the fixed center opening cell so the opening reveal always starts cleanly with zero adjacent mines.

- `easy_01_6x6_4m` (6×6, 4 mines, 11.1%, seed 101)
- `easy_02_7x7_6m` (7×7, 6 mines, 12.2%, seed 202)
- `easy_03_8x8_9m` (8×8, 9 mines, 14.1%, seed 303)
- `medium_01_9x9_13m` (9×9, 13 mines, 16.0%, seed 404)
- `medium_02_10x10_18m` (10×10, 18 mines, 18.0%, seed 505)
- `medium_03_12x12_26m` (12×12, 26 mines, 18.1%, seed 606)
- `hard_01_14x14_36m` (14×14, 36 mines, 18.4%, seed 707)
- `hard_02_16x16_48m` (16×16, 48 mines, 18.8%, seed 808)

## Policies (16 verified runs)

1. `baseline_single_cell_rule`: local single-cell deduction (`remaining == 0` -> reveal neighbors; `remaining == len(unknown)` -> flag neighbors), breaking stalls by lexicographically first unrevealed cell.
2. `tas_csp_subset_prob`: single-cell rules + pairwise subset-difference deduction (`A ⊆ B`) + connected-component exact CSP backtracking for forced safe/mine cells and minimum mine-probability guessing when forced.

## Action Encoding & Metrics

- Actions: `["R", r, c]` (reveal) and `["F", r, c]` (flag).
- `metric_label`: `safe_cells_revealed` (`higher_is_better: true`).
- `final_score`: number of safe cells revealed before winning or hitting a mine.
- `frames_or_moves`: total actions executed.
- `solved` (and `extra.solved`): `true` only when every safe cell is revealed with zero mine hits.

## Verification

Every generated replay is replayed twice from scratch in independent upstream-backed `Grid` instances, verifying identical `determinism_hash`, `actions_sha256`, and `state_sha256` (`sha256:`-prefixed).
