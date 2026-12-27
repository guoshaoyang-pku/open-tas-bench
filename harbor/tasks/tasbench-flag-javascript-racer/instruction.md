# Flagship: JavaScript Racer v4 (v4_final_lap1)

Complete Lap 1 and minimize lap time (seconds, lower is better) on jakesgordon/javascript-racer v4.final (`v4_final_lap1`, seed 42).

## Spec
- **Task / Game**: `tasbench-flag-javascript-racer` | `javascript-racer` / `v4_final_lap1` (seed `42`)
- **Runtime / Portability**: `js_flagship` / `portable_cross_platform` (`vendor:harbor/runtime/vendor/flagship/javascript-racer`; read-only in `tasbench-base:latest`)
- **Metric**: `lap_time_s` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: score `300.0` (`18000` steps, `hold_up_baseline`) -> score `128.15` (`7744` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"javascript-racer","level_id":"v4_final_lap1","rng_seed":42,"actions":[...]}
```
- **Actions**: Array of per-tick steering/throttle strings (`N` or subset of `U`, `D`, `L`, `R`).

## Verification
- Double-run deterministic replay in two fresh subprocesses; mismatches, illegal actions, or invalid JSON score `0.0`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_flagship.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
