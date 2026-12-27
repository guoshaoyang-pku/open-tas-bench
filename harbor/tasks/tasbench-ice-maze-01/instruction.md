# Ice Maze Level-01 Shortest Slide Path

Slide across frictionless ice on ice-01 to reach the goal in minimal moves (lower is better).

## Spec
- **Task / Game**: `tasbench-ice-maze-01` | `ice_maze` / `ice-01` (seed `0`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/ice_maze.py` (`IceMazeEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `slides` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `12.0` (`greedy_baseline`) -> `7.0` (`7` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ice_maze","level_id":"ice-01","rng_seed":0,"actions":[...]}
```
- **Actions**: List of slide directions in `{"U","D","L","R"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
