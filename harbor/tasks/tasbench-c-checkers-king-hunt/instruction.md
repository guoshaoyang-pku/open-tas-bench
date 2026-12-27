# Checkers-Engine C11 King Hunt Match

Win Checkers scenario `endgame_king_hunt` with maximal material margin in source-compiled C11 `Checkers-Engine`.

## Spec
- **Task / Game**: `tasbench-c-checkers-king-hunt` | `ext_c_checkers_engine` / `endgame_king_hunt` (seed `1006`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_checkers_engine/` (compiled from vendored C source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled`
- **Metric**: `win_margin_score (win: 200+15*margin-plies, draw: 15*margin, loss: -200+15*margin+plies)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `60.0` (`ext_c_checkers_engine_baseline_d1`) -> `270` (`5` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_checkers_engine","level_id":"endgame_king_hunt","rng_seed":1006,"actions":[...]}
```
- **Actions**: List of Checkers ply dicts `{p, from, to, cap, promo, cont, d, eval, nodes}` verified via source-compiled C11 `Checkers-Engine`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_c.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
