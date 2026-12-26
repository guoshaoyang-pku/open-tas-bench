# Upstream Metadata: m-strzelec/fifteen-puzzle-solver

- **Adapter ID**: `ext_py_mstrzelec_15puzzle`
- **Upstream Repository**: `m-strzelec/fifteen-puzzle-solver`
- **Upstream URL**: https://github.com/m-strzelec/fifteen-puzzle-solver
- **Upstream Commit**: `48e4932930f828abc224f585b4b60db13046cab4`
- **License**: MIT (verbatim copy in `UPSTREAM_LICENSE`)
- **Language**: Python 3
- **Genre**: 15-Puzzle sliding tile search (bounded DFS baseline vs A* optimal solver)
- **Batch 68 Smoke Status**: `PASS_CORE`

## Vendored Files (`upstream/`)

- `main.py` — unmodified upstream CLI entry point.
- `Project/board.py` — unmodified upstream `Board` state representation and move transition engine.
- `Project/algorithms.py` — unmodified upstream `Algorithms` (`bfs`, `dfs`, `astr`).
- `Project/charts.py` — unmodified upstream chart helper.

## Adapter Notes

- **Zero modification** to upstream engine files. `adapter.py` imports `Project.board.Board` and `Project.algorithms.Algorithms` directly from `upstream/` (or `--upstream-dir`).
- **8 diverse solvable boards**: generated deterministically via fixed-seed non-backtracking walks from the goal state across scramble lengths 4, 6, 8, 10, 12, 14, 15, and 16.
- **2 agents per board (16 replays total)**:
  - `baseline` (`baseline_dfs_rdul_d10`): unmodified upstream `Algorithms(board).dfs("RDUL", limit=10)`.
  - `tas_solver` (`tas_astar_manh`): unmodified upstream `Algorithms(board).astr("manh")`.
- Note: upstream `Algorithms.astr("manh")` sums Manhattan distance along the main diagonal (`zip(range(rows), range(cols))`), which remains admissible (never overestimates) and solves all 8 boards optimally in sub-second time on CPU.
- Every run is double-run verified by independently executing both the solver search and a clean action replay on fresh `Board` instances, confirming identical final board states, solve status, and `sha256:`-prefixed determinism hashes.
