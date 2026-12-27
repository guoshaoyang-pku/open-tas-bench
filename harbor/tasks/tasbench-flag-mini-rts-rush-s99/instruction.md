# Flagship: Mini RTS Rush (seat0_vs_3bots_full_victory, seed 99)

Maximize aggressive wave-push combat score (`kills*100 + enemy_hall_damage`) in Mini RTS Rush (`seat0_vs_3bots_full_victory`, seed 99).

## Spec
- **Task / Game**: `tasbench-flag-mini-rts-rush-s99` | `ext_mini_rts_rush` / `seat0_vs_3bots_full_victory` (seed `99`)
- **Runtime / Portability**: `js_flagship` / `portable_cross_platform` (`vendor:harbor/runtime/vendor/flagship/mini-rts`; read-only in `tasbench-base:latest`)
- **Metric**: `combat_progress_score (kills*100 + enemy_hall_damage)` (higher is better)
- **Baseline / Target**: score `0.0` (`10767` steps, `baseline_noop`) -> score `3700` (`18631` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_mini_rts_rush","level_id":"seat0_vs_3bots_full_victory","rng_seed":99,"actions":[...]}
```
- **Actions**: Sparse array of `[tick, command_object]` pairs.

## Verification
- Double-run deterministic replay in two fresh subprocesses; mismatches, illegal actions, or invalid JSON score `0.0`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_flagship.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
