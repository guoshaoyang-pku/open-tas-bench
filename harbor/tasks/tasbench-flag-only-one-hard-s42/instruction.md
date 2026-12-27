# Flagship: Only One Hard (full_run_5_levels_no_hit_48_kills, seed 42)

Maximize kills under the 10800-tick no-hit hard gauntlet in Only One Hard (`full_run_5_levels_no_hit_48_kills`, seed 42).

## Spec
- **Task / Game**: `tasbench-flag-only-one-hard-s42` | `ext_only_one_hard` / `full_run_5_levels_no_hit_48_kills` (seed `42`)
- **Runtime / Portability**: `js_flagship` / `portable_cross_platform` (`vendor:harbor/runtime/vendor/flagship/only-one`; read-only in `tasbench-base:latest`)
- **Metric**: `kills` (higher is better)
- **Baseline / Target**: score `0.0` (`894` steps, `baseline_noop`) -> score `12` (`10800` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_only_one_hard","level_id":"full_run_5_levels_no_hit_48_kills","rng_seed":42,"actions":[...]}
```
- **Actions**: Array of per-tick strings (`N`, `SPACE`, or comma-separated `W,A,S,D,SPACE,ATK` with optional `@mx,my` aim).

## Verification
- Double-run deterministic replay in two fresh subprocesses; mismatches, illegal actions, or invalid JSON score `0.0`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_flagship.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
