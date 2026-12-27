# Centipede Micro 15x18 Target Clear

Maximize score clearing centipede segments and mushrooms on the 15x18 field (seed 42).

## Spec
- **Task / Game**: `tasbench-centipede-field` | `centipede_micro` / `field-15x18` (seed `42`, `30.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/centipede_micro.py` (`CentipedeMicroEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); continuous score
- **Baseline / Target**: `1490.0` (`sweep_fire_baseline`) -> `1510.0` (`189` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"centipede_micro","level_id":"field-15x18","rng_seed":42,"actions":[...]}
```
- **Actions**: List of tokens in `{"left","right","up","down","fire","left_fire","right_fire","noop"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
