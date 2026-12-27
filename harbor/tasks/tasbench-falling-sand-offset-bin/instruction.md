# Falling Sand Micro Ramp Routing

Place deflector blocks to funnel all 40 falling sand grains into the offset target bin.

## Spec
- **Task / Game**: `tasbench-falling-sand-offset-bin` | `falling_sand_micro` / `offset-bin-40` (seed `0`, `30.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/falling_sand_micro.py` (`FallingSandMicroEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `grains_captured` (higher is better); continuous score
- **Baseline / Target**: `0.0` (`noop_baseline`) -> `40.0` (`56` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"falling_sand_micro","level_id":"offset-bin-40","rng_seed":0,"actions":[...]}
```
- **Actions**: List of `[op, x, y]` triples (`op`: 0=wait, 1=place deflector, 2=remove; `0<=x<24`, `0<=y<20`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
