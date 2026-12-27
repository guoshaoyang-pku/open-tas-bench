# Flagship: JavaScript Tiny Platformer (level-json-default)

Maximize treasure + monster score (100/coin + 250/kill) over 1800 ticks at 60 Hz on JavaScript Tiny Platformer (`level-json-default`, seed 42).

## Spec
- **Task / Game**: `tasbench-flag-tiny-platformer` | `ext-tiny-platformer` / `level-json-default` (seed `42`)
- **Runtime / Portability**: `js_flagship` / `portable_cross_platform` (`in_repo:harness/adapters/ext_web/tiny_platformer/upstream`; read-only in `tasbench-base:latest`)
- **Metric**: `score` (higher is better)
- **Baseline / Target**: score `100.0` (`1800` steps, `baseline-hold-right`) -> score `1050` (`1800` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext-tiny-platformer","level_id":"level-json-default","rng_seed":42,"actions":[...]}
```
- **Actions**: Array of integer bitmasks (0..7: 1=left, 2=right, 4=jump) at 60 Hz.

## Verification
- Double-run deterministic replay in two fresh subprocesses; mismatches, illegal actions, or invalid JSON score `0.0`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_flagship.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
