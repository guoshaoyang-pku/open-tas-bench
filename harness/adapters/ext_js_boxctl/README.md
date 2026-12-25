# ext_js_boxctl

Deterministic Node.js/TypeScript harness and exact move-optimal A\* solver suite for `agayushh/boxctl` (Batch 43 #6, MIT license, commit `3f0d1a29` / `3f0d1a29a9006d01224ed9b4bcab3bd63d83fcc0`, 50 Microban Sokoban levels by David W. Skinner).

## Game Rules & Determinism
- Imports compiled upstream modules directly from `dist/engine/{parse,game,solver,coords,types}.js` and `dist/levels/campaign.js` (zero DOM, zero `Math.random`, zero runtime dependencies).
- Canonical actions: `["up", "down", "left", "right"]` (exact upstream `Dir` enum).
- Stepping uses upstream `applyMove`, `isSolved`, and `boxesOnGoals` directly; every replay is also cross-checked against upstream `Session.tryMove` for `won`, `moves`, and `pushes`.
- Objective (`final_score`, `higher_is_better: true`): `10000 - total_moves` when solved (`frames_or_moves = total_steps`).
- `determinism_hash`: SHA-256 of the canonical JSON per-step trace (`step, player, boxes, on_goal, moves, pushes, blocked, solved`).
- `actions_sha256`: SHA-256 of the canonical JSON `actions` array.

## Solvers
- `baseline_upstream_push_bfs`: Upstream built-in push-BFS solver (`dist/engine/solver.js:solve`), which finds push-optimal solutions with generally suboptimal total move counts (matches upstream `parMoves`/`parPushes`).
- `tas_astar_move_optimal`: Exact move-optimal A\* (`w = 1.0`) with dead-square pruning (reverse-push-BFS reachability), 2x2 freeze-deadlock pruning, and an admissible & consistent lower bound combining exact min-weight bipartite matching (bitmask DP over reverse-push-BFS box→goal distances) plus `max(0, min_unplaced(manhattan(player, box) - 1))`. Popping a goal state with `f = g` mathematically proves no shorter move sequence exists.

## Curated Levels (10 levels, easy/medium/hard/expert, 2–6 boxes)
`1`, `3`, `5`, `6`, `7`, `8`, `9`, `10`, `14`, `19`

- Baseline (`upstream_push_bfs`): 621 total moves across 10 levels (10/10 solved).
- TAS (`astar_move_optimal_w1`): **540 total moves** across 10 levels (10/10 solved, **10/10 optimality proven**, **81 moves saved / -13.0%**).

## Usage (on `pro5kvrdma2`)
```bash
nice -n 10 /tmp/open-tas-bench-env/node-v22-linux-x64/bin/node cli.mjs \
  --repo-path /dev/shm/boxctl_work/repo --mode all --out-dir /dev/shm/boxctl_work/runs
nice -n 10 /tmp/open-tas-bench-env/node-v22-linux-x64/bin/node cli.mjs \
  --repo-path /dev/shm/boxctl_work/repo --mode verify --verify-files /dev/shm/boxctl_work/runs/ext_js_boxctl_*.json
```
