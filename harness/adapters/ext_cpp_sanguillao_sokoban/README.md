# ext_cpp_sanguillao_sokoban

Adapter for [SanGuillao/SokobanSolver](https://github.com/SanGuillao/SokobanSolver) (`Unspecified` license, commit `0647de30be7d`, C++11).

## Shim Details
- Compiles unmodified upstream `Sokoban.cpp`, `Moving.cpp`, `BFS.cpp`, `DFS.cpp`, and `Astar.cpp` alongside `harness.cpp` (which exposes `Sokoban::Stage`, `listOfStorageLoc`, and `listOfBoxesLoc` via `#define private public` around `#include "Sokoban.h"`).
- Replaces the interactive `std::cin` menu (`Sokoban::Control()`) with a deterministic CLI (`--cmd solve-baseline | solve-tas | verify`).
- Replays and verifies every action strictly through upstream `Sokoban::MoveUp/MoveDown/MoveLeft/MoveRight`, `PutSBack`, `GetRobot`, and `CheckIfEnd`, cross-checked against an independent Python reference simulator.

## Curated Levels (8 total, 16 verified runs)
All boards use the upstream `O` (wall), `R` (robot), `B` (box), `S` (storage), `' '` (floor) format, enclosed in walls, with zero boxes initially on storage tiles (matching `Sokoban::Initialize` invariants):
1. `upstream_default_7x8_2box` (loaded verbatim from upstream `Puzzles.txt`, LF-normalized)
2. `easy_line_5x7_1box` (easy, 1 box)
3. `easy_corner_6x7_2box` (easy, 2 boxes)
4. `medium_alcove_7x7_2box` (medium, 2 boxes)
5. `medium_pillar_7x8_2box` (medium, 2 boxes)
6. `hard_gate_7x8_3box` (hard, 3 boxes)
7. `hard_switchback_8x8_3box` (hard, 3 boxes)
8. `very_hard_vault_8x9_4box` (very_hard, 4 boxes)

## Solvers & Verification
- **Baseline** (`baseline_dfs_bounded`): bounded DFS (`depth <= 80`, `max_expansions <= 25000`) stepping directly through upstream `MoveRight`, `MoveUp`, `MoveLeft`, `MoveDown` order (matching upstream `DFS.cpp` child expansion order), reconstructing exact action paths via parent indices.
- **TAS Optimal** (`tas_astar_optimal`): admissible move-optimal A* (`f = g + h`, min-cost bipartite/Manhattan lower bound, corner deadlock pruning, push tie-break) stepping through upstream `Move*`, `PutSBack`, and `CheckIfEnd`.
- Every run is double-run verified (`verified_double_run: true`) and cross-checked in Python (`cpp_python_replay_match: true`).

## Reproduction
```bash
g++ -std=c++11 -O2 -I<upstream_dir> \
  harness.cpp \
  <upstream_dir>/Sokoban.cpp <upstream_dir>/Moving.cpp \
  <upstream_dir>/BFS.cpp <upstream_dir>/DFS.cpp <upstream_dir>/Astar.cpp \
  -o harness
python3 run_and_verify.py --binary ./harness --out-dir ./runs
```
