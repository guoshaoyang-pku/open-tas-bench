# Upstream Source: `ljiang9/hitori`

- **Repository**: https://github.com/ljiang9/hitori
- **Commit SHA**: `353740eac83c44fc04aecd47a6c8b449cc5afc4e`
- **License**: MIT (`upstream/LICENSE`, Copyright (c) 2026 ljiang9)
- **Runtime Dependencies**: Zero (Python standard library only)
- **Screening Verdict**: `PASS_CORE` (Batch 50 #3)

## Vendored Files

Copied unmodified from the exact commit above under `upstream/`:

- `upstream/LICENSE`
- `upstream/README.md`
- `upstream/__main__.py`
- `upstream/hitori.py`

## Benchmark Design

- **Grid sizes & seeds**: 8 deterministic square Hitori puzzles across `5x5`, `6x6`, `7x7`, and `8x8` (two explicit seeds per size: `42`, `101`).
  - `5x5_s42`, `5x5_s101`: generated directly via unmodified `upstream/hitori.py:generate(5, random.Random(seed))`.
  - `6x6`–`8x8`: generated via unmodified `upstream/hitori.py:random_latin(n, rng)` + the same 35% mutation rule, verified solvable with the TAS constraint-propagation solver (upstream `parse_grid` restricts CLI input to 4×4/5×5, while `Solver`, `random_latin`, and `check_solution` support arbitrary `n×n`).
- **Metric**: `shaded_edits (minimize cells shaded to reach valid Hitori solution)` (`higher_is_better: false`).
- **Baseline policy (`baseline_upstream_backtrack`)**: Unmodified upstream `hitori.Solver(grid, max_nodes=250_000)` (row-major naive backtracking with local duplicate/adjacency checks and isolated-cell connectivity pruning).
- **TAS policy (`tas_constraint_propagation_bt`)**: Exact deterministic constraint-propagation + backtracking solver (sandwich `A-B-A` unshaded rule, adjacent-pair `A-A` third-duplicate shaded rule, unique-cell unshaded rule, iterative duplicate/neighbor propagation, full white-cell connectivity pruning, duplicate-count MRV branching, unshaded-first value ordering).
- **Double-run verification**: All 16 runs verified identically across two independent runs on `pro5kvrdma2` (Python 3.10.12, `nice -n 10`, zero GPU, `/dev/shm/hitori_work` cleaned afterward) for `determinism_hash`, `actions_sha256`, `state_sha256`, `final_score`, `frames_or_moves`, `solved`, and `extra.solved`.

## Reproduction

```bash
nice -n 10 python3 harness/adapters/ext_py_hitori/adapter.py submissions/runs
```
