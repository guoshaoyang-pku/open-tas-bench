# Asteroids Micro Wave-1 Lead-Aim Survival

Clear asteroid fragments on wave-1 while dodging collisions to maximize score (seed 42).

## Spec
- **Task / Game**: `tasbench-asteroids-wave1` | `asteroids_micro` / `wave-1` (seed `42`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/asteroids_micro.py` (`AsteroidsMicroEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); continuous score
- **Baseline / Target**: `660.0` (`spin_shoot_baseline`) -> `1560.0` (`369` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"asteroids_micro","level_id":"wave-1","rng_seed":42,"actions":[...]}
```
- **Actions**: List of tokens in `{"left","right","thrust","fire","thrust_fire","left_fire","right_fire","noop"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
