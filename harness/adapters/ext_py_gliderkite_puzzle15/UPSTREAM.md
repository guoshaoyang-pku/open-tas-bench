# Upstream Metadata: `ext_py_gliderkite_puzzle15`

- **Repository:** https://github.com/gliderkite/puzzle15
- **Commit SHA:** `2598ea09134f06b269a0983fde490f0fbb2ea3a8`
- **License:** MIT (`Copyright (c) 2014 gliderkite`) — copied verbatim to `UPSTREAM_LICENSE`
- **Language:** Python 3 (stdlib only, zero DOM/GUI dependencies)
- **Batch Screen:** External Repo Smoke Screen Batch 62 (`PASS_CORE`)
- **Vendored Files:** `upstream/puzzle15.py`
- **Adapter Integration:** Directly imports and executes upstream `puzzle15.py` primitives (`is_solvable`, `is_solved`, `manhattan_dist`, `hamming_dist`, `_neighbors`, `_compute_priority`, `Puzzle`, `solve15_heuristic`, `solve`).
- **Policies Compared:**
  - `baseline`: Bounded greedy Manhattan descent (`baseline_greedy_manhattan`) using upstream `manhattan_dist` and `_neighbors`, forbidding immediate backtracking and stopping on local minima or at 80 moves.
  - `tas`: Upstream `puzzle15` solver (`tas_upstream_solver`), seeded with `solve15_heuristic(board, subOpt=True)` and refined with deterministic priority-queue search using upstream `Puzzle` / `_compute_priority` (bounded at 20,000 expansions for reproducible fast execution), with full step-by-step adjacency and goal-state replay verification.
