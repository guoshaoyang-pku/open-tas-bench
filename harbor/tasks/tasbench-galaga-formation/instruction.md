# Galaga Micro 3x6 Formation Dive-Dodge

Destroy diving Galaga formation enemies while evading fire to maximize score (seed 42).

## Spec
- **Task / Game**: `tasbench-galaga-formation` | `galaga_micro` / `formation-3x6` (seed `42`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/galaga_micro.py` (`GalagaMicroEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); continuous score
- **Baseline / Target**: `590.0` (`sweep_baseline`) -> `2740.0` (`584` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"galaga_micro","level_id":"formation-3x6","rng_seed":42,"actions":[...]}
```
- **Actions**: List of tokens in `{"left","right","fire","left_fire","right_fire","noop"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
