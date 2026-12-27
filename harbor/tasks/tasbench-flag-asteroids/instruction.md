# Flagship: HTML5 Asteroids (classic-780x540)

Maximize arcade score over 3600 ticks (60 s @ 60 Hz) in dmcinnes/HTML5-Asteroids (`classic-780x540`, seed 42).

## Spec
- **Task / Game**: `tasbench-flag-asteroids` | `ext_asteroids` / `classic-780x540` (seed `42`)
- **Runtime / Portability**: `js_flagship` / `portable_cross_platform` (`vendor:harbor/runtime/vendor/flagship/html5-asteroids`; read-only in `tasbench-base:latest`)
- **Metric**: `score` (higher is better)
- **Baseline / Target**: score `1480.0` (`3600` steps, `ext_asteroids_baseline_spin_shoot`) -> score `7140` (`3600` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_asteroids","level_id":"classic-780x540","rng_seed":42,"actions":[...]}
```
- **Actions**: Array of key-combo strings (`none` or `+`-joined subset of `left`, `right`, `up`, `space`).

## Verification
- Double-run deterministic replay in two fresh subprocesses; mismatches, illegal actions, or invalid JSON score `0.0`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_flagship.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
