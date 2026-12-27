# Lunar Lander Micro Fuel-Optimal Touchdown

Land softly on the Mare Tranquillitatis pad while maximizing remaining fuel score (seed 42).

## Spec
- **Task / Game**: `tasbench-lunar-lander-mare` | `lunar_lander_micro` / `mare-tranquillitatis` (seed `42`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/lunar_lander_micro.py` (`LunarLanderMicroEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `landing_fuel_score` (higher is better); continuous score
- **Baseline / Target**: `0.0` (`hover_baseline`) -> `1197.5` (`272` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"lunar_lander_micro","level_id":"mare-tranquillitatis","rng_seed":42,"actions":[...]}
```
- **Actions**: List of thruster tokens in `{"N","M","L","R","ML","MR"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
