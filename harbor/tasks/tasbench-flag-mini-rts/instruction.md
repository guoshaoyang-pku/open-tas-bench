# Flagship: Mini RTS (seat0_vs_3bots_full_victory)

Maximize combat progress score (`kills*100 + enemy_hall_damage`) against 3 AI bots over up to 36000 ticks in Mini RTS (`seat0_vs_3bots_full_victory`, seed 42).

## Spec
- **Task / Game**: `tasbench-flag-mini-rts` | `ext_mini_rts` / `seat0_vs_3bots_full_victory` (seed `42`)
- **Runtime / Portability**: `js_flagship` / `portable_cross_platform` (`vendor:harbor/runtime/vendor/flagship/mini-rts`; read-only in `tasbench-base:latest`)
- **Metric**: `combat_progress_score (kills*100 + enemy_hall_damage)` (higher is better)
- **Baseline / Target**: score `0.0` (`10767` steps, `baseline_noop`) -> score `3073` (`35999` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_mini_rts","level_id":"seat0_vs_3bots_full_victory","rng_seed":42,"actions":[...]}
```
- **Actions**: Sparse array of `[tick, command_object]` pairs (e.g. `[0, {"k":"train","b":1,"t":0}]`).

## Verification
- Double-run deterministic replay in two fresh subprocesses; mismatches, illegal actions, or invalid JSON score `0.0`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_flagship.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
