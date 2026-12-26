# Upstream Metadata: pinkston3/slitherlink

- **Adapter ID**: `ext_py_slitherlink_pinkston`
- **Upstream Repository**: `pinkston3/slitherlink`
- **Upstream URL**: https://github.com/pinkston3/slitherlink
- **Upstream Commit**: `18395840a60da984cac13d70ad21af1989e5951a`
- **License**: GPL-3.0 (verbatim copy in `UPSTREAM_LICENSE`)
- **Language**: Python 3
- **Genre**: Slitherlink loop logic solver
- **Batch 64 Smoke Status**: `PASS_WITH_SHIM`

## Vendored Files (`upstream/`)

- `slsolve.py` — unmodified upstream solver and `Puzzle` board representation.
- `puzzles/` — 8 upstream puzzle files spanning 5x5, 7x7, 8x8, 10x10, and 15x15 grids:
  - `5x5_hard_1.txt`
  - `7x7_hard_1.txt`
  - `7x7_hard_3.txt`
  - `7x7_hard_5.txt`
  - `8x8_1.txt`
  - `10x10_hard_1.txt`
  - `10x10_hard_2.txt`
  - `15x15_hard_1.txt`

## Shim Notes

1. `upstream/slsolve.py` executes CLI argument parsing at module import time; `adapter.py` imports it with `sys.argv = ["slsolve.py"]` and redirected stdout while keeping `upstream/slsolve.py` unmodified.
2. `upstream/slsolve.py` calls `random.randint` and `random.shuffle` in `solve_puzzle()`; `adapter.py` seeds Python's `random` module deterministically (`RNG_SEED = 703`) before every run.
3. Upstream `Puzzle.is_solved()` raises `IndexError` on empty path dicts; `adapter.py` applies an independent strict Slitherlink loop verifier (exact clue counts, dot degree in `{0, 2}`, non-empty link set, and single connected closed component via BFS).
4. `tas_slsolve_search` applies a bounded attempt cap (`TAS_MAX_ATTEMPTS = 200`) over the exact upstream `iter_solve()` + `enumerate_moves()` search loop so unsolved hard grids terminate deterministically.
