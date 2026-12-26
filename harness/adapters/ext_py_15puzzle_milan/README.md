# ext_py_15puzzle_milan

Headless open-tas-bench adapter for [MilanPecov/15-Puzzle-Solvers](https://github.com/MilanPecov/15-Puzzle-Solvers) (commit `8826e6314378d4da29e3ce3e9055cfe4b9651eb2`, MIT license — see `UPSTREAM_LICENSE`).

## Shim & Upstream Modules
The upstream package `__init__.py` imports `main.py` (`run_ui`). `adapter.py` installs a minimal in-memory package shim in `sys.modules["fifteen_puzzle_solvers"]` to load the unmodified upstream `domain/puzzle.py`, `services/puzzle/heuristic.py`, and `services/puzzle/validation.py` modules headlessly.

## Policies
- `baseline`: Bounded greedy best-first search using upstream `PuzzleHeuristicService.heuristic_misplaced` (budget: 1,200 node expansions).
- `tas_idastar`: Optimal IDA* using admissible Manhattan Distance + Linear Conflict from upstream `PuzzleHeuristicService`.

## Instances
8 deterministic 4x4 15-puzzle instances (`easy_01_d6` through `expert_02_d44`) generated via fixed-seed non-backtracking walks from the solved board and verified solvable via upstream `PuzzleValidationService.is_solvable`.
