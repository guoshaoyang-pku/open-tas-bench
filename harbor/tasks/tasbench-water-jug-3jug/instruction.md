# Water Jug 8-5-3 Target-4 Optimal Pours

Measure exactly 4 liters using jugs of capacity (8, 5, 3) in minimal pours (lower is better).

## Spec
- **Task / Game**: `tasbench-water-jug-3jug` | `water_jug` / `jug-3-8-5-3-4` (seed `0`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/water_jug.py` (`WaterJugEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `pours` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1060.0` (`random_baseline`) -> `6.0` (`6` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"water_jug","level_id":"jug-3-8-5-3-4","rng_seed":0,"actions":[...]}
```
- **Actions**: List of `["pour", src, dst]`, `["fill", idx]`, or `["empty", idx]` commands (`0<=idx<3`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
