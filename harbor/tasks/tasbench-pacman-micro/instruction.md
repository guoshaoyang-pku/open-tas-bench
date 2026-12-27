# Pac-Man Micro 11x13 Pellet & Ghost Escape

Maximize pellet and survival score in the deterministic 11x13 Pac-Man maze (seed 7).

## Spec
- **Task / Game**: `tasbench-pacman-micro` | `pacman_micro` / `micro-11x13` (seed `7`, `10.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/pacman_micro.py` (`PacmanMicroEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score` (higher is better); continuous score
- **Baseline / Target**: `20.0` (`random_baseline`) -> `1170.0` (`300` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"pacman_micro","level_id":"micro-11x13","rng_seed":7,"actions":[...]}
```
- **Actions**: List of movement directions in `{"U","D","L","R"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
