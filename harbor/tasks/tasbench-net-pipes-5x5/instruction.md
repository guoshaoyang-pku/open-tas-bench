# Net Pipes 5x5 Rotation Graph Solver

Rotate all 5x5 network pipes into a single leak-free spanning tree in minimal rotations.

## Spec
- **Task / Game**: `tasbench-net-pipes-5x5` | `net_pipes` / `grid_5x5` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/net_pipes.py` (`NetPipesEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `final_score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-288.0` (`random_baseline`) -> `1024.0` (`26` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"net_pipes","level_id":"grid_5x5","rng_seed":42,"actions":[...]}
```
- **Actions**: List of `[row, col]` tile rotation coordinates (`0<=row,col<5`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
