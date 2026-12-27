# Flagship: ROYGBIV (full_spectrum_boss_perfect_speed150)

Maximize enemy kills over up to 9000 ticks in the prism bullet-hell shooter ROYGBIV (`full_spectrum_boss_perfect_speed150`, seed 42).

## Spec
- **Task / Game**: `tasbench-flag-roygbiv` | `ext_roygbiv` / `full_spectrum_boss_perfect_speed150` (seed `42`)
- **Runtime / Portability**: `js_flagship` / `portable_cross_platform` (`vendor:harbor/runtime/vendor/flagship/roygbiv`; read-only in `tasbench-base:latest`)
- **Metric**: `kills (unicorns felled)` (higher is better)
- **Baseline / Target**: score `35.0` (`9000` steps, `baseline_noop`) -> score `191` (`7663` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_roygbiv","level_id":"full_spectrum_boss_perfect_speed150","rng_seed":42,"actions":[...]}
```
- **Actions**: Array of per-tick strings (`N`, `1`/`2`/`3` upgrade pick, or subset of `U`, `D`, `L`, `R`, `1`, `2`, `3`).

## Verification
- Double-run deterministic replay in two fresh subprocesses; mismatches, illegal actions, or invalid JSON score `0.0`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_flagship.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
