# Bomberman Micro 11x9 Safe Arena Clear

Eliminate enemies and destructible bricks safely in the 11x9 Bomberman arena (seed 42).

## Spec
- **Task / Game**: `tasbench-bomberman-arena` | `bomberman_micro` / `arena-11x9` (seed `42`, `10.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/bomberman_micro.py` (`BombermanMicroEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); continuous score
- **Baseline / Target**: `10.0` (`random_walk_bomb_baseline`) -> `990.0` (`147` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"bomberman_micro","level_id":"arena-11x9","rng_seed":42,"actions":[...]}
```
- **Actions**: List of tokens in `{"up","down","left","right","bomb","noop"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
