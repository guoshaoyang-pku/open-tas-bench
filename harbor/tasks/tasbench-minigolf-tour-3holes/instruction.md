# MiniGolf 2D 3-Hole Bank-Shot Tour

Complete all 3 MiniGolf holes using bank shots in minimal total strokes (lower is better).

## Spec
- **Task / Game**: `tasbench-minigolf-tour-3holes` | `minigolf_2d` / `tour-3holes` (seed `42`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/minigolf_2d.py` (`MiniGolf2DEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `total_strokes` (lower is better); continuous score
- **Baseline / Target**: `24.0` (`straight_baseline`) -> `7.0` (`7` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"minigolf_2d","level_id":"tour-3holes","rng_seed":42,"actions":[...]}
```
- **Actions**: List of `"<angle_deg>:<power>"` putt strings across the 3-hole course.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
