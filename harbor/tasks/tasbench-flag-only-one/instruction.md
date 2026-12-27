# Flagship: Only One (full_run_5_levels_1life)

Maximize kills in the 5-level arena combat gauntlet Only One (`full_run_5_levels_1life`, seed 42).

## Spec
- **Task / Game**: `tasbench-flag-only-one` | `ext_only_one` / `full_run_5_levels_1life` (seed `42`)
- **Runtime / Portability**: `js_flagship` / `portable_cross_platform` (`vendor:harbor/runtime/vendor/flagship/only-one`; read-only in `tasbench-base:latest`)
- **Metric**: `kills` (higher is better)
- **Baseline / Target**: score `0.0` (`894` steps, `noop_baseline`) -> score `12` (`3311` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_only_one","level_id":"full_run_5_levels_1life","rng_seed":42,"actions":[...]}
```
- **Actions**: Array of per-tick strings (`N`, `SPACE`, or comma-separated `W,A,S,D,SPACE,ATK` with optional `@mx,my` cursor aim).

## Verification
- Double-run deterministic replay in two fresh subprocesses; mismatches, illegal actions, or invalid JSON score `0.0`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_flagship.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
