# `ext_cpp_load_n_lock` (`h8man/Load-n-Lock`)

Deterministic C++17 headless harness and TAS adapter for **`h8man/Load-n-Lock`** (Batch 39 #6, MIT, commit `17feb4be`), driving upstream `src/game/GameLogic.cpp` and `src/game/Cutscene.cpp` directly with zero game-rule modifications.

## Files
- `harness.cpp`: v1 C++17 CLI harness (`--mode solve|replay`, `baseline_greedy`, `tas_min_moves`, `tas_min_pushes`) linking directly against `game::GameLogic`.
- `run_and_verify.py`: v1 Wave 29 build & double-run verification script (`level01`–`level03`).
- `harness_v2.cpp`: v2 C++17 CLI harness with compact `CompactState` hashing, admissible reverse-pull bipartite-matching + static all-pairs walk-to-push-pos lower bound, pull-BFS dead-square pruning, and 2×2 freeze deadlock checks.
  - `tas_v2_opt_moves`: exact lexicographic `(moves, pushes)`-optimal A* that continues popping until `min_open(f_moves) > best_goal_moves`, formally proving global move-optimality (and minimum pushes at optimal moves).
  - `tas_v2_opt_pushes`: exact lexicographic `(pushes, moves)`-optimal A* in exact `(player, boxes)` space that continues popping until `min_open(f_pushes, f_moves) >= best_goal`, formally proving global push-optimality (and minimum moves at optimal pushes).
- `run_and_verify_v2.py`: builds `harness_v2.cpp` with `nice -n 10 g++ -std=c++17 -O2 -Wall -Wextra` on `pro5kvrdma2`, solves & proves all 11 standard levels (`level01`–`level11`), performs double-run SHA-256 verification directly through `GameLogic`, and writes canonical replays to `submissions/runs/ext_cpp_load_n_lock_*_v2*.json`.

## Verified v1 Results (Wave 29, preserved untouched)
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

## Verified v2 Exact Results (`pro5kvrdma2`, all 11 levels proved globally optimal, double-run SHA-256 verified)
On all 11 levels (`level01`–`level11`), exact lexicographic `(moves, pushes)` and `(pushes, moves)` optima coincide.

| Level | Optimal Moves | Optimal Pushes | `h0` (pushes / moves) | `tas_v2_opt_moves` Exp. / ms | `tas_v2_opt_pushes` Exp. / ms | Δ vs Wave 29 `tas_min_pushes` | Proved |
| --- | ---: | ---: | :---: | ---: | ---: | :---: | :---: |
| `level01` | **10** | **6** | 6 / 6 | 86 / 0.070 | 55 / 0.067 | -1 move (11→10) | Yes |
| `level02` | **30** | **14** | 12 / 12 | 843 / 0.456 | 566 / 0.321 | -2 moves (32→30) | Yes |
| `level03` | **51** | **11** | 11 / 11 | 913 / 0.383 | 591 / 0.264 | -2 moves (53→51) | Yes |
| `level04` | **34** | **13** | 9 / 10 | 1,402 / 0.929 | 1,240 / 0.823 | New level | Yes |
| `level05` | **17** | **5** | 3 / 5 | 906 / 0.500 | 403 / 0.219 | New level | Yes |
| `level06` | **56** | **16** | 12 / 13 | 1,286 / 0.640 | 1,083 / 0.533 | New level | Yes |
| `level07` | **35** | **7** | 5 / 5 | 11,598 / 8.266 | 1,093 / 0.794 | New level | Yes |
| `level08` | **72** | **22** | 12 / 13 | 29,222 / 23.113 | 27,611 / 22.169 | New level | Yes |
| `level09` | **60** | **25** | 25 / 25 | 149,441 / 290.093 | 29,021 / 50.491 | New level | Yes |
| `level10` | **61** | **20** | 18 / 19 | 19,225 / 11.681 | 14,003 / 8.280 | New level | Yes |
| `level11` | **35** | **20** | 12 / 12 | 304,951 / 866.887 | 173,608 / 462.615 | New level | Yes |
