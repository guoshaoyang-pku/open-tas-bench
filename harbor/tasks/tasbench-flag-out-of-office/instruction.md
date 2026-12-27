# Flagship: Out of Office (meadow_normal)

Maximize enemy kills in the top-down twin-stick arena shooter Out of Office (`meadow_normal`, dif=1, seed 42).

## Spec
- **Task / Game**: `tasbench-flag-out-of-office` | `ext_out_of_office` / `meadow_normal` (seed `42`)
- **Runtime / Portability**: `js_flagship` / `portable_cross_platform` (`vendor:harbor/runtime/vendor/flagship/out-of-office`; read-only in `tasbench-base:latest`)
- **Metric**: `kills` (higher is better)
- **Baseline / Target**: score `0.0` (`648` steps, `noop_baseline`) -> score `1868` (`10791` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_out_of_office","level_id":"meadow_normal","rng_seed":42,"actions":[...]}
```
- **Actions**: Array of per-tick strings (`N`, `P:<idx>` perk select, or comma-separated `W,A,S,D,F,B` with `@mx,my` aim).

## Verification
- Double-run deterministic replay in two fresh subprocesses; mismatches, illegal actions, or invalid JSON score `0.0`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_flagship.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
