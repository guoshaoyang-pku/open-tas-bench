# TSP Grid-14 Shortest Tour Optimization

Find the shortest Euclidean Hamiltonian cycle over the 14 deterministic cities (lower is better).

## Spec
- **Task / Game**: `tasbench-tsp-grid-14` | `tsp_grid` / `grid-14` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/tsp_grid.py` (`EnvTSPGrid`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Tour length (lower is better)` (lower is better); continuous score
- **Baseline / Target**: `514.5619` (`nearest_neighbor_baseline`) -> `405.1483` (`14` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"tsp_grid","level_id":"grid-14","rng_seed":42,"actions":[...]}
```
- **Actions**: List of 14 distinct city indices in `0..13` specifying the tour order.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
