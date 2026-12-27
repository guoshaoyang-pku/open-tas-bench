# Celeste Micro 3-Room Summit Speedrun

Clear all 3 rooms of summit-3rooms using jump/dash/wall-grab tech in minimal ticks (lower is better).

## Spec
- **Task / Game**: `tasbench-celeste-summit` | `celeste_micro` / `summit-3rooms` (seed `0`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/celeste_micro.py` (`CelesteMicroEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `total_frames` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `2628.0` (`walk_jump_baseline`) -> `215.0` (`215` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"celeste_micro","level_id":"summit-3rooms","rng_seed":0,"actions":[...]}
```
- **Actions**: List of frame action strings composed of `L,R,U,D,J,G,X` joined by `+` (e.g. `"R+J"`, `"R+D"`, `"L+G+U"`, or `""`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
