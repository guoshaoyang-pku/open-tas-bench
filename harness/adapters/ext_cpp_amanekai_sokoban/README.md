# `ext_cpp_amanekai_sokoban`

Adapter for [`AmaneKai/sokoban-solver`](https://github.com/AmaneKai/sokoban-solver) (Batch 43 #4, commit `3259709e92481386f7f5cba99cb5350255b400ce`).

## License & Provenance
- **Solver code**: MIT License (`Copyright (c) 2026 Amane Kai`).
- **Maps**: The 2,768 puzzle files in upstream `maps/` come from their respective authors and are **not** covered by the MIT license. This adapter references curated map filenames and SHA-256 hashes without bundling upstream map collections.

## Curated Levels (8 maps, 1–6 boxes, 6 collections)
| `level_id` | Collection | Upstream map file | Size | Boxes |
| --- | --- | --- | --- | ---: |
| `microban_001` | Microban | `25-1_Sokoban-Microban-1.txt` | 6×7 | 2 |
| `microban_004` | Microban | `25-4_Sokoban-Microban-4.txt` | 8×6 | 3 |
| `microban_011` | Microban | `25-11_Sokoban-Microban-11.txt` | 9×8 | 2 |
| `mini_cosmos_001` | Mini-Cosmos | `4-1_Sokoban-Mini-Cosmos-1.txt` | 8×8 | 1 |
| `micro_cosmos_001` | Micro-Cosmos | `5-1_Sokoban-Micro-Cosmos-1.txt` | 9×7 | 4 |
| `boxxle1_001` | Boxxle-1 | `2-1_Sokoban-Boxxle-1-1.txt` | 9×9 | 3 |
| `tbox_001` | TBox | `100-1_Sokoban-TBox-1.txt` | 10×9 | 4 |
| `original_001` | Original-and-Extra | `1-1_Sokoban-Original-and-Extra-1.txt` | 19×11 | 6 |

## Files
- `harness.cpp` — Independent deterministic Sokoban replay simulator (`--replay`) and admissible bitmask-DP bipartite-matching A*/weighted A* move-optimal solver (`--solve-opt`). Compiles with `g++ -O3 -std=c++20 -march=native -Wall -Wextra`.
- `run_and_verify.py` — Runs upstream `portfolio` (C++20) baseline, upstream `super` (C11), and `harness --solve-opt`; cross-checks every replay with both Python and C++ independent step simulators; verifies double-run SHA-256 equivalence; writes `submissions/runs/ext_cpp_amanekai_sokoban_<level>_<variant>.json`.

## Action Encoding & Metric
- Canonical Sokoban step actions: `u`/`d`/`l`/`r` (walk), `U`/`D`/`L`/`R` (push).
- Primary metric: `moves_to_solve` (`higher_is_better: false`).
- `determinism_hash`: SHA-256 over the full step-by-step trace (board size, map SHA-256, initial state, per-step player coordinates and push flag, final solved/moves/pushes/boxes_on_goal).
- `actions_sha256`: SHA-256 over canonical JSON-serialized `actions` list.
