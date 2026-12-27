# Billiards Micro 3-Ball Minimum Strokes

Pocket all 3 object balls without scratching in as few strokes as possible (lower is better).

## Spec
- **Task / Game**: `tasbench-billiards-rack-3balls` | `billiards_micro` / `rack-3balls` (seed `42`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/billiards_micro.py` (`BilliardsMicroEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `total_strokes` (lower is better); continuous score
- **Baseline / Target**: `44.0` (`naive_aim_baseline`) -> `3.0` (`3` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"billiards_micro","level_id":"rack-3balls","rng_seed":42,"actions":[...]}
```
- **Actions**: List of `"<angle_deg>:<power>"` shot strings.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
