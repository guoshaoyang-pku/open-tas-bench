# Frogger Micro 13x9 Timing Crossing

Cross highway traffic and river logs to reach the goal bank in minimal ticks (lower is better).

## Spec
- **Task / Game**: `tasbench-frogger-highway-river` | `frogger_micro` / `highway-river-13x9` (seed `42`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/frogger_micro.py` (`FroggerMicroEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `clear_frames` (lower is better); continuous score
- **Baseline / Target**: `1200.0` (`rush_up_baseline`) -> `67.0` (`67` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"frogger_micro","level_id":"highway-river-13x9","rng_seed":42,"actions":[...]}
```
- **Actions**: List of tokens in `{"up","down","left","right","noop"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
