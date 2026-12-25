# ext_cpp_vittorio_sokoban

Adapter for [vittorioromeo/sokoban-rs-cpp](https://github.com/vittorioromeo/sokoban-rs-cpp) (MIT License, commit `d43642ac5a414ae62968016144b9b68b3b3eab5f`, single-file C++17 `cpp/sokoban.cpp`).

## Shim Details
- Compiles `upstream/cpp/sokoban.cpp` directly without modifying upstream source.
- Replaces `system("clear")` with `((void)0)`, renames `main` to `upstream_sokoban_main`, and includes `<cstdint>` / `<cstdlib>` before the upstream source.
- Replays every action sequence strictly through the upstream `Game::movePlayer` / `moveBox` methods (`--cmd verify`), bypassing the interactive `std::getchar()` loop.

## Curated Levels (7 total, 14 verified runs)
All boards are 8×8 (matching upstream `boardWidth = 8, boardHeight = 8`), enclosed in walls, with zero boxes initially on goals (matching `Game`'s `d_goalsLeft` constructor invariant).
- `easy_open_8x8_1box` (easy, 1 box)
- `easy_corner_8x8_2box` (easy, 2 boxes)
- `medium_pillar_8x8_2box` (medium, 2 boxes)
- `medium_corridor_8x8_3box` (medium, 3 boxes)
- `hard_split_8x8_3box` (hard, 3 boxes)
- `hard_vault_8x8_4box` (hard, 4 boxes)
- `upstream_default_8x8_5box` (very_hard, 5 boxes — loaded directly from upstream `tileLayer` + `objectLayer`)

## Reproduction
```bash
g++ -std=c++17 -O2 -Wall -Wextra -o harness harness.cpp
python3 run_and_verify.py --binary ./harness --out-dir ./runs
```

## Solvers & Verification
- Baseline (`baseline_greedy_weighted_h12`): weighted A* (`f = g + 12*h`, corner deadlock pruning).
- TAS Optimal (`tas_astar_exact_opt`): admissible exact move-optimal A* (`f = g + h`, tie-broken on pushes, corner deadlock pruning). Cross-checked against exact BFS (`solve-bfs`) on 6/7 levels (exact match on all 6; `upstream_default_8x8_5box` exceeded the 1.5M-node BFS cap but was solved optimally by A* in 3,831,816 expansions).
- Every run is double-run verified through upstream `Game::movePlayer` and cross-checked against an independent Python reference replay (`cpp_python_replay_match: true`, `verified_double_run: true`).
