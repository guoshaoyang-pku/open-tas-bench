# 2048 Standard 4x4 Score Optimization

Maximize final merge score on the deterministic 4x4 2048 board (seed 42).

## Spec
- **Task / Game**: `tasbench-2048-standard` | `2048` / `standard-4x4` (seed `42`, `0.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/env_2048.py` (`Env2048`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); continuous score
- **Baseline / Target**: `360.0` (`random_baseline`) -> `24320.0` (`1200` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"2048","level_id":"standard-4x4","rng_seed":42,"actions":[...]}
```
- **Actions**: List of direction strings in `{"U", "D", "L", "R"}` (one per move).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
