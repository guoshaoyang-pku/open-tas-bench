# `ext_cpp_load_n_lock` (`h8man/Load-n-Lock`)

Deterministic C++17 headless harness and TAS adapter for **`h8man/Load-n-Lock`** (Batch 39 #6, MIT, commit `17feb4be`), driving upstream `src/game/GameLogic.cpp` and `src/game/Cutscene.cpp` directly with zero game-rule modifications.

## Files
- `harness.cpp`: C++17 CLI harness with `--mode solve|replay`, linking directly against `game::GameLogic`.
  - `baseline_greedy`: greedy best-first search in move space (Manhattan sum heuristic, corner-only deadlock check).
  - `tas_min_moves`: exact A* minimal-move solver in move space (admissible reverse-pull BFS bipartite-matching heuristic, full pull-BFS dead-square pruning, 2×2 freeze deadlock check).
  - `tas_min_pushes`: exact A* minimal-push solver in canonical push space (reachable-region canonical key, shortest walk segment BFS, reverse-pull matching lower bound, dead-square & 2×2 freeze deadlock checks).
- `run_and_verify.py`: builds the binary with `nice -n 10 g++ -std=c++17 -O2 -Wall -Wextra` on `pro5kvrdma2`, runs all 3 solvers on `level01`, `level02`, and `level03`, performs double-run replay verification directly through `GameLogic`, and emits canonical replay JSONs to `submissions/runs/ext_cpp_load_n_lock_*.json`.

## Verified Results (`pro5kvrdma2`, double-run SHA-256 verified)
| Level | Solver | Solved | Moves | Pushes | Δ Moves vs Baseline | Expansions |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| `level01` | `baseline_greedy` | Yes | 12 | 6 | — | 14 |
| `level01` | `tas_min_moves` | Yes | **10** | 6 | -2 | 85 |
| `level01` | `tas_min_pushes` | Yes | 11 | **6** | -1 | 27 |
| `level02` | `baseline_greedy` | Yes | 32 | 14 | — | 107 |
| `level02` | `tas_min_moves` | Yes | **30** | 14 | -2 | 865 |
| `level02` | `tas_min_pushes` | Yes | 32 | **14** | 0 | 73 |
| `level03` | `baseline_greedy` | Yes | 53 | 11 | — | 829 |
| `level03` | `tas_min_moves` | Yes | **51** | 11 | -2 | 932 |
| `level03` | `tas_min_pushes` | Yes | 53 | **11** | 0 | 42 |
