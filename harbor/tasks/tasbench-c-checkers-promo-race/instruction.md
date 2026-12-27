# Checkers-Engine C11 Promo Race Match

Win Checkers scenario `midgame_promotion_race` with maximal material margin in source-compiled C11 `Checkers-Engine`.

## Spec
- **Task / Game**: `tasbench-c-checkers-promo-race` | `ext_c_checkers_engine` / `midgame_promotion_race` (seed `1005`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_checkers_engine/` (compiled from vendored C source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled`
- **Metric**: `win_margin_score (win: 200+15*margin-plies, draw: 15*margin, loss: -200+15*margin+plies)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `60.0` (`ext_c_checkers_engine_baseline_d1`) -> `192` (`68` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_checkers_engine","level_id":"midgame_promotion_race","rng_seed":1005,"actions":[...]}
```
- **Actions**: List of Checkers ply dicts `{p, from, to, cap, promo, cont, d, eval, nodes}` verified via source-compiled C11 `Checkers-Engine`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_c.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
