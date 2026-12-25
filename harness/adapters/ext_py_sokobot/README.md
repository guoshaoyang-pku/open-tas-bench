# ext_py_sokobot

Deterministic pure-Python harness and optimal A* + deadlock-pruning TAS solver for `rumbleFTW/sokobot` (Batch 48 `PASS_CORE`, MIT license, commit `b4c6445f134055bc8712f98312ff0c6162f8f535`).

## Game Rules & Determinism
- Directly loads levels from upstream `levels.py`, `boxxle1.py`, and `boxxle2.py` with zero `pygame` dependency.
- Tile encoding matches upstream: `0` floor, `1` wall, `2` goal, `3` box, `5` box on goal, `6` exterior void.
- Step semantics match upstream `funcs.isLegal`, `funcs.move`, and `funcs.check`; every solved replay is cross-checked directly against upstream `funcs.py`.
- Canonical actions: `["s", "d", "w", "a"]` mapped to upstream `(dx, dy)` deltas `(0,1), (1,0), (0,-1), (-1,0)`.
- Objective (`final_score`, `higher_is_better: true`): `10000 - move_count` when solved (`0` otherwise), with `frames_or_moves = move_count`. Both `move_count` and `push_count` are recorded in `extra` and `notes`, and `solved` is stored both at top level and in `extra.solved`.
- Upstream note: `aStarManhattan.py` in upstream `b4c6445f13` recomputes `hx` from the initial `gameState.matrix` instead of `newState.matrix` (ignoring `g`), and `breadthFirstSearch.py` / `aStarManhattan.py` store `q`, `pq`, and `stateHist` as module globals. Our adapter isolates state per call.

## Solvers
- `baseline_bfs`: Deterministic BFS following upstream `breadthFirstSearch.possibleMoves` order with corner deadlock pruning and O(1) visited-state set (capped at 250k expansions / 15s).
- `tas_astar_deadlock`: Exact move-optimal A* (`w = 1.0`) with:
  - Reverse-push BFS distance table per goal (exact static `dead_squares` pruning)
  - Exact minimum-weight bipartite matching (bitmask DP) + disjoint keeper-to-nearest-unplaced-box Manhattan lower bound (admissible & consistent)
  - Dynamic 2x2 freeze deadlock detection and corner pruning
  - Push-count tie-breaking among equal-`f` optimal states

## Curated Levels (8 levels across `levels.py`, `boxxle1.py`, `boxxle2.py`)
`levels_l1`, `levels_l3`, `levels_l4`, `levels_l5`, `levels_l6`, `boxxle1_l1`, `boxxle1_l3`, `boxxle2_l1`
(Excluded `boxxle2_l4` which has 13 boxes / 12 goals upstream, and `boxxle2_l3` which lacks a bottom wall border.)

## Usage (on `pro5kvrdma2`)
```bash
nice -n 10 python3 cli.py --repo-path /dev/shm/sokobot_work/sokobot --mode all --out-dir /dev/shm/sokobot_work/runs
nice -n 10 python3 cli.py --repo-path /dev/shm/sokobot_work/sokobot --mode verify --verify-files /dev/shm/sokobot_work/runs/ext_py_sokobot_*.json
```
