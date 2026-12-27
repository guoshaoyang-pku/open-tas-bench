# Pendulum Cart 4-Waypoint Discrete LQR Control

Balance the inverted pendulum while tracking all 4 target waypoints for maximum score.

## Spec
- **Task / Game**: `tasbench-pendulum-cart-waypoints` | `pendulum_cart` / `waypoints-4` (seed `0`, `50.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/pendulum_cart.py` (`PendulumCartEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `control_score` (higher is better); continuous score
- **Baseline / Target**: `76.72` (`sign_angle_baseline`) -> `980.76` (`500` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"pendulum_cart","level_id":"waypoints-4","rng_seed":0,"actions":[...]}
```
- **Actions**: List of discrete cart force commands in `{-1, 0, 1}` over 500 ticks.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
