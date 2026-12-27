# Flagship: Rainbowball 2 (div0-match0)

Win Fluffy League Match 1 and maximize score points in Rainbowball 2 (`div0-match0`, seed 42).

## Spec
- **Task / Game**: `tasbench-flag-rainbowball-2` | `ext_rainbowball_2` / `div0-match0` (seed `42`)
- **Runtime / Portability**: `js_flagship` / `portable_cross_platform` (`vendor:harbor/runtime/vendor/flagship/rainbowball-2`; read-only in `tasbench-base:latest`)
- **Metric**: `score_points` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: score `0.0` (`5861` steps, `baseline_noop`) -> score `60` (`6776` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_rainbowball_2","level_id":"div0-match0","rng_seed":42,"actions":[...]}
```
- **Actions**: Array of per-tick button strings (`N` or subset of `L`, `R`, `U`, `D`, `A`, `B`).

## Verification
- Double-run deterministic replay in two fresh subprocesses; mismatches, illegal actions, or invalid JSON score `0.0`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_flagship.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
