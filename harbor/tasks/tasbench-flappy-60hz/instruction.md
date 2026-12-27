# Flappy 60 Hz Gap Pilot

Clear as many deterministic pipes as possible at 60 Hz (seed 7).

## Spec
- **Task / Game**: `tasbench-flappy-60hz` | `flappy-60hz` / `classic-60hz` (seed `7`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/env_flappy.py` (`EnvFlappy`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `pipes cleared` (higher is better); continuous score
- **Baseline / Target**: `0.0` (`periodic_flap_baseline`) -> `44.0` (`3600` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"flappy-60hz","level_id":"classic-60hz","rng_seed":7,"actions":[...]}
```
- **Actions**: List of integers `0` (coast) or `1` (flap) at 60 Hz (up to 3,600 ticks).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
