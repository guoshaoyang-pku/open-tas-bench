# `ext_py_ikreb_sokoban`

Headless `open-tas-bench` adapter for **Ikreb1/Sokoban** (MIT License, commit `9a3ddaf88a0709addfbec1a3cdc662c4859a869f`).

## Upstream Provenance

- **Repository:** https://github.com/Ikreb1/Sokoban
- **Commit:** `9a3ddaf88a0709addfbec1a3cdc662c4859a869f` (`9a3ddaf88a07`)
- **License:** MIT (`UPSTREAM_LICENSE`, Copyright (c) 2021 Breki Ingibjargarson)
- **Engine:** Pure stdlib Python (`sokoban.py`, 243 lines, 0 DOM, 0 RNG/time)

## Shim Summary

`adapter.py` wraps upstream `ParseLevel`, `execute`, `movePlayer`, and `CheckWinState` directly with minimal shims:

1. Stubs `onMoveCompleted()` and `printLevel()` to suppress upstream's auto-play loop (`playLevel()`), stdout spam, and `nextLevel()` `IndexError` past the 2 built-in levels.
2. Guards upstream's `movePlayer()` omission where pushing a box checks `!= WALL and != BOX` but omits `!= BOX_AND_GOAL`.
3. Accepts custom rectangular XSB level strings in addition to verbatim upstream `level1` and `level2`.

## Benchmark Suite (8 Levels × 2 Policies = 16 Replays)

- **Baseline (`baseline_greedy_manhattan`):** Greedy best-first search using Manhattan box-to-goal distance, no deadlock pruning, 4,000-node expansion cap.
- **TAS (`tas_astar_deadlock_pruned`):** Exact move-optimal A* with admissible reverse-push distance heuristic, static dead-square pruning, and 2×2 deadlock detection (250,000-node cap).
- **Metric:** `moves_to_solve` (`higher_is_better: false`).
- **Execution host:** `pro5kvrdma2` (`nice -n 10`, Python `3.10.12`, zero GPU, `/dev/shm/ikreb_sokoban_work`, cleaned after run).

| Level ID | Source | Difficulty | Boxes | Baseline Solved | Baseline Moves | TAS Solved | TAS Moves | TAS Pushes | Ref Moves |
| --- | --- | --- | ---: | :---: | ---: | :---: | ---: | ---: | ---: |
| `upstream_01_twin_rooms` | `upstream:sokoban.py:level1` | easy | 2 | yes | 6 | yes | 6 | 2 | 7 |
| `upstream_02_vault_5box` | `upstream:sokoban.py:level2` | hard | 7 (1 pre-placed) | no (budget) | 20 | yes | 34 | 12 | 39 |
| `classic_03_single_corridor` | `classic_xsb` | easy | 1 | yes | 2 | yes | 2 | 2 | — |
| `classic_04_two_box_turn` | `classic_xsb` | easy | 2 | yes | 19 | yes | 11 | 5 | — |
| `classic_05_split_pocket` | `classic_xsb` | medium | 2 | yes | 7 | yes | 7 | 3 | — |
| `classic_06_tri_alcove` | `classic_xsb` | medium | 3 | yes | 9 | yes | 9 | 3 | — |
| `classic_07_cross_3box` | `classic_xsb` | medium | 3 | yes | 26 | yes | 13 | 7 | — |
| `classic_08_chamber_4box` | `classic_xsb` | hard | 4 | no (budget) | 41 | yes | 26 | 14 | — |

## Highlights

- **16/16 double-run determinism match** on `determinism_hash`, `actions_sha256`, and `state_sha256`.
- TAS A* beats upstream's hardcoded `levelOneSolve` (6 vs 7 moves) and `levelTwoSolve` (34 vs 39 moves).
- Baseline greedy solves 6/8; hits honest `budget_exceeded` (`solved: false`) on `upstream_02_vault_5box` and `classic_08_chamber_4box`.
