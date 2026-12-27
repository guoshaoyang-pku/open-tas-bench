# Flagship: Canvas Vampire Survivors (crypt_nightmare_reaper_clear)

Maximize survival composite score (`kills*10 + time*5 + level*25`) in Sunken Crypt Nightmare mode (`crypt_nightmare_reaper_clear`, seed 42).

## Spec
- **Task / Game**: `tasbench-flag-vampire-survivors` | `ext_vampire_survivors` / `crypt_nightmare_reaper_clear` (seed `42`)
- **Runtime / Portability**: `js_flagship` / `portable_cross_platform` (`vendor:harbor/runtime/vendor/flagship/canvas-vampire-survivors`; read-only in `tasbench-base:latest`)
- **Metric**: `score` (higher is better)
- **Baseline / Target**: score `105.0` (`956` steps, `baseline_noop`) -> score `2077` (`14179` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_vampire_survivors","level_id":"crypt_nightmare_reaper_clear","rng_seed":42,"actions":[...]}
```
- **Actions**: Array of per-tick strings (`N` or movement subset of `L`, `R`, `U`, `D` with optional `0`/`1`/`2` upgrade choice).

## Verification
- Double-run deterministic replay in two fresh subprocesses; mismatches, illegal actions, or invalid JSON score `0.0`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_flagship.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
