# Match-3 Classic 8x8 Cascade Optimization

Maximize cascade clear score over 30 deterministic Match-3 swaps (seed 42).

## Spec
- **Task / Game**: `tasbench-match3-classic-8x8` | `match3` / `classic-8x8` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/match3.py` (`Match3Env`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score` (higher is better); continuous score
- **Baseline / Target**: `2280.0` (`random_valid_baseline`) -> `3880.0` (`30` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"match3","level_id":"classic-8x8","rng_seed":42,"actions":[...]}
```
- **Actions**: List of `["swap", r1, c1, r2, c2]` commands on the 8x8 gem grid.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
