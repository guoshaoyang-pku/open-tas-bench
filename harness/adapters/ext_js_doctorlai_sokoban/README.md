# ext_js_doctorlai_sokoban

Deterministic Node.js/TypeScript harness and exact move-optimal A\* solver suite for `DoctorLai/sokoban-web` (Batch 44 #2, MIT license, commit `86b9831e` / `86b9831e010b42b66f55c2f34b9baf5579b630bf`, 73 bundled Sokoban levels across `world1`–`world4` and `gen`).

## Game Rules & Determinism
- Imports unmodified upstream TypeScript modules directly from `src/core/{level,state}.ts` and `src/solver/{solver,deadlock}.ts` using Node.js v22 `stripTypeScriptTypes` via `ts_loader.mjs` (zero `npm install`, zero build step, zero DOM, zero `Math.random` in core/solver).
- Canonical actions: `["U", "D", "L", "R"]` (exact upstream `Dir` union).
- Stepping uses upstream `parseLevel`, `applyMove`, and `isWin` directly.
- Objective (`final_score`, `higher_is_better: true`): `10000 - total_moves` when solved (`frames_or_moves = total_moves`).
- `determinism_hash`: SHA-256 of the canonical JSON per-step trace (`step, player, boxes, on_goal, moves, pushes, blocked, solved`).
- `actions_sha256`: SHA-256 of the canonical JSON `actions` array.

## Solvers
- `baseline_upstream_min_pushes`: Upstream built-in minimum-push solver (`src/solver/solver.ts:solveMinPushes`), which optimizes push count (`g + 1` per push) and lazily reconstructs walk paths with BFS.
- `tas_astar_move_optimal`: Exact move-optimal A\* (`w = 1.0`) over `(player, sorted_boxes)` with upstream dead-square pruning (`computeDeadSquares`), 2x2 freeze-deadlock pruning, and an admissible & consistent lower bound combining exact min-weight bipartite matching (bitmask DP over reverse-push-BFS box→goal distances) plus `max(0, min_unplaced(manhattan(player, box) - 1))`. Popping a goal state with `f = g` mathematically proves no shorter move sequence exists.

## Curated Levels (8 diverse levels, 2–5 boxes, all 5 level groups)
`world1-001`, `world1-003`, `world1-007`, `world1-010`, `world2-001`, `world3-014`, `world4-005`, `gen-1770292114393`

- Baseline (`upstream_solveMinPushes`): 411 total moves across 8 levels (8/8 solved).
- TAS (`astar_move_optimal_w1`): **267 total moves** across 8 levels (8/8 solved, **8/8 optimality proven**, **144 moves saved / -35.0%**).

## Usage (on `pro5kvrdma2`)
```bash
nice -n 10 /tmp/open-tas-bench-env/node-v22-linux-x64/bin/node cli.mjs \
  --repo-path /dev/shm/doctorlai_sokoban_work/repo --mode all --out-dir /dev/shm/doctorlai_sokoban_work/runs
nice -n 10 /tmp/open-tas-bench-env/node-v22-linux-x64/bin/node cli.mjs \
  --repo-path /dev/shm/doctorlai_sokoban_work/repo --mode verify --verify-files /dev/shm/doctorlai_sokoban_work/runs/ext_js_doctorlai_sokoban_*.json
```
