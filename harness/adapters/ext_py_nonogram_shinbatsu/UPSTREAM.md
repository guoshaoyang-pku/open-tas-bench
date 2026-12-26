# Upstream Metadata: `ext_py_nonogram_shinbatsu`

- **Repository:** https://github.com/shinbatsu/Nonogram-Solver
- **Commit SHA:** `2a4a1af2a96d067270c57900c5053309515314ac` (short: `2a4a1af2a96d`)
- **License:** MIT (`Copyright (c) 2018 Shinbatsu`) — copied verbatim to `UPSTREAM_LICENSE`
- **Language:** Python 3 (stdlib only; zero random/time/DOM dependencies)
- **Batch Screen:** External Repo Smoke Screen Batch 63 (`PASS_CORE`)
- **Vendored Files:** `upstream/dp.py`, `upstream/line_solver.py`, `upstream/main.py`
- **Adapter Integration:** Directly imports and executes upstream `line_solver.solve_lines` (backed by `dp.dp`) and `main.cycle` unmodified on the `'?'` / `'X'` / `'.'` board representation.
- **Policies Compared:**
  - `baseline`: Single-pass upstream `solve_lines` over all rows and then all columns (no iterative fixed-point loop, no probing or backtracking).
  - `tas`: Full upstream iterative fixed-point `cycle` (`solve_lines` + memoized `dp`), followed by deterministic clue-slack probing (matching upstream `main.py` ordering) and deterministic recursive backtracking with `cycle` propagation until a valid complete solution is verified or the node limit is reached.
