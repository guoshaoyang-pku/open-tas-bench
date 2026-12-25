# ext_py_sokoban_ai

Deterministic pure-Python harness and exact move-optimal A\* solver suite for `vlanx/Sokoban-AI` (Batch 42 #5, MIT license, commit `33cd68b5`, 167 `.xsb` levels).

## Game Rules & Determinism
- Directly loads levels via upstream `mapa.Map` and `consts.Tiles` (zero `pygame` dependency).
- Step semantics match upstream `game.py`: canonical actions are `["w", "a", "s", "d"]` (up, left, down, right). Walking onto an empty/goal cell increments `moves`; pushing a box into an open cell increments `pushes`; blocked moves leave board state unchanged while incrementing `steps` and `blocked_moves`.
- Upstream score formula: `50000 * puzzles + 5000 * box_on_goal - 100 * pushes - steps` (recorded in `extra.upstream_score`).
- Benchmark objective (`final_score`, `higher_is_better: true`): `10000 - total_moves` when solved (monotonically rewards minimum total moves; `frames_or_moves = total_moves`).
- `determinism_hash` is the SHA-256 of the canonical JSON per-step state trace (`step, keeper, boxes, on_goal, moves, pushes, blocked, solved`).
- `actions_sha256` is the SHA-256 of the canonical JSON `actions` array.
- Every replay is double-run verified (`verified_double_run: true`).

## Solvers
- `baseline_wastar_w8`: Deterministic weighted-A\* (`w = 8.0`) using bipartite reverse-push-BFS matching heuristic with dead-square and 2x2 deadlock pruning. Fast and suboptimal, establishing a realistic non-optimal baseline.
- `tas_astar_move_optimal`: Exact move-optimal A\* (`w = 1.0`) with an **admissible and consistent** lower bound combining exact min-weight bipartite matching (bitmask DP over reverse-push-BFS box→goal distances) plus `max(0, min_unplaced(manhattan(keeper, box) - 1))`. Returning a goal state at `f = g` mathematically proves no shorter move sequence exists.

## Curated Levels (8 levels, 3–6 boxes)
`11`, `14`, `43`, `49`, `50`, `63`, `99`, `92`

## Usage (on `pro5kvrdma2`)
```bash
nice -n 10 python3 cli.py --repo-path /tmp/open-tas-ext-batch42/vlanx__Sokoban-AI --mode all --out-dir /dev/shm/sokoban_ai_work/runs
nice -n 10 python3 cli.py --repo-path /tmp/open-tas-ext-batch42/vlanx__Sokoban-AI --mode verify --verify-files /dev/shm/sokoban_ai_work/runs/ext_py_sokoban_ai_*.json
```
