# Upstream Source: `MohammadrezaAmani/Kakuro`

- **Repository**: https://github.com/MohammadrezaAmani/Kakuro
- **Commit SHA**: `30953fd32aaf41cb681072752f2e3d568c05313d`
- **Commit Date**: `2025-02-17 17:39:50 +0330` (`refactor code style`)
- **License**: MIT (`upstream/LICENSE`)
- **Runtime Dependencies**: Zero (Python standard library only)
- **Screening Verdict**: `PASS_CORE` (Batch 44 #7)

## Vendored Files

Copied unmodified from the exact commit above under `upstream/`:

- `upstream/LICENSE`
- `upstream/kakuro/__init__.py`
- `upstream/kakuro/board.py`
- `upstream/kakuro/config.py`
- `upstream/kakuro/game.py`
- `upstream/kakuro/node.py`

## Benchmark Design

- **Difficulty tiers**: `easy` (5×5, 10–11 cells), `medium` (6×6, 15 cells), `hard` (7×7, 21 cells)
- **Deterministic seeds**: `42`, `99` (6 unique-solution puzzles total, verified via exact backtracking `count_and_solve(..., limit=2) == 1`). `easy_s42` uses the exact showcase puzzle from upstream `main.py`.
- **Zero runtime RNG / clock / DOM**: All 6 boards are static text grids parsed directly through upstream `Board(text)` and `Config`.
- **Baseline policy (`baseline_upstream_arc_consistency`)**: Runs upstream's `Board.remove_non_intersection(hi, vi, n1, n2)` to a fixed point (up to 20 iterations) and places only forced positions reported by `Node.value_right` / `Node.value_down` without branching/backtracking. Honestly records `solved: false` / `is_cleared: false` when it stalls.
- **TAS policy (`tas_exact_optimal_backtrack_free`)**: Solves each unique-solution puzzle via exact MRV + forward checking and emits the optimal backtrack-free placement sequence placing every `?` cell exactly once (`frames_or_moves == empty_cells`, zero guesses, zero undos, zero backtracks).
- **Double-run & Solution Verification**: Replays every action enforcing cell legality (no overwriting, digits 1–9, no duplicate digits in any horizontal/vertical clue run, partial sums never exceeding clue targets, completed sums exactly matching clue targets), verifies identical SHA-256 `determinism_hash`, `actions_sha256`, `final_score`, `frames_or_moves`, and `solved` across two independent runs on `pro5kvrdma2` (Python 3.10.12, `nice -n 10`, zero GPU).

## Reproduction

```bash
nice -n 10 python3 harness/adapters/ext_py_kakuro/adapter.py submissions/runs
```
