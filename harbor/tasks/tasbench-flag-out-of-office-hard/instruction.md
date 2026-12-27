# Flagship: Out of Office Hard (meadow_hard_gauntlet_w40)

Maximize enemy kills on HARD difficulty (1.4x enemy HP/spawns, dif=2) in Out of Office Hard (`meadow_hard_gauntlet_w40`, seed 42).

## Spec
- **Task / Game**: `tasbench-flag-out-of-office-hard` | `ext_out_of_office_hard` / `meadow_hard_gauntlet_w40` (seed `42`)
- **Runtime / Portability**: `js_flagship` / `portable_cross_platform` (`vendor:harbor/runtime/vendor/flagship/out-of-office`; read-only in `tasbench-base:latest`)
- **Metric**: `kills` (higher is better)
- **Baseline / Target**: score `0.0` (`645` steps, `noop_baseline`) -> score `2536` (`9648` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_out_of_office_hard","level_id":"meadow_hard_gauntlet_w40","rng_seed":42,"actions":[...]}
```
- **Actions**: Array of per-tick strings (`N`, `P:<idx>` perk select, or comma-separated `W,A,S,D,F,B` with `@mx,my` aim).

## Verification
- Double-run deterministic replay in two fresh subprocesses; mismatches, illegal actions, or invalid JSON score `0.0`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_flagship.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
