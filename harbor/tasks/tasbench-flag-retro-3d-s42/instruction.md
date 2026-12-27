# Flagship: Retro 3D Platformer (retro3d_tower_full_clear, seed 42)

Collect >=10/12 coins without falling out of bounds and land on the tower goal deck within 900 ticks in Retro 3D (`retro3d_tower_full_clear_10coins_no_fall`, seed 42).

## Spec
- **Task / Game**: `tasbench-flag-retro-3d-s42` | `ext_retro_3d` / `retro3d_tower_full_clear_10coins_no_fall` (seed `42`)
- **Runtime / Portability**: `js_flagship` / `portable_cross_platform` (`vendor:harbor/runtime/vendor/flagship/retro-3d-example`; read-only in `tasbench-base:latest`)
- **Metric**: `score (100/coin + 500 goal)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: score `0.0` (`900` steps, `baseline_noop`) -> score `1600` (`485` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_retro_3d","level_id":"retro3d_tower_full_clear_10coins_no_fall","rng_seed":42,"actions":[...]}
```
- **Actions**: Array of per-tick button strings (`N` or subset of `L`, `R`, `U`, `D`, `A`, `B`).

## Verification
- Double-run deterministic replay in two fresh subprocesses; mismatches, illegal actions, or invalid JSON score `0.0`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_flagship.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
