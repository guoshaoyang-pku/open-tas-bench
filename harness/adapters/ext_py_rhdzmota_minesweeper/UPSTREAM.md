# Upstream Metadata: RHDZMOTA/minesweeper

- **Repository**: `RHDZMOTA/minesweeper`
- **URL**: https://github.com/RHDZMOTA/minesweeper
- **Commit SHA**: `fe00ab19a0c26c4ba770dd22145814d9b71f1eb4`
- **License**: MIT (`UPSTREAM_LICENSE`, copied verbatim from upstream `LICENSE`)
- **Copyright**: Copyright (c) 2021 Rodrigo Hernández Mota
- **Batch**: Batch 58 `PASS_CORE` candidate
- **Language / Dependencies**: Pure Python 3 (zero external dependencies)
- **Vendored Files**: `upstream/minesweeper/{__init__.py,board.py,solver.py}`

## Integration Notes

- The adapter imports upstream `Grid`, `Cell`, and `Status` from `upstream/minesweeper/board.py` to represent the player-visible board state and serialize canonical board snapshots via `Grid.to_string()`.
- Upstream `Grid.get_aware(i, j)` uses `row_start = i if i - 1 <= 0 else i - 1` (and the same pattern for `col_start`), which skips row/column index `0` when `i == 1` or `j == 1`. To avoid incorrect adjacency on row/column 1 without modifying the vendored upstream files, `adapter.py` computes exact 8-connected neighbor coordinates directly when simulating reveals and running deduction solvers, while keeping the vendored upstream files unmodified.
- Upstream `solver.py` enumerates full combinatorial state expansions over hints without interactive mine-reveal/guessing semantics, so `adapter.py` provides two deterministic interactive policies (a single-cell local-rule baseline and a subset-reduction + exact component CSP / probability-minimizing TAS solver) for full Minesweeper gameplay evaluation.
