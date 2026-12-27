# EXL/2048 C11 Midgame Scattered Expectimax

Maximize deterministic 2048 score on scenario `midgame_scattered_s505` in source-compiled C11 `EXL/2048`.

## Spec
- **Task / Game**: `tasbench-c-exl2048-midgame-scattered` | `ext_c_exl_2048` / `midgame_scattered_s505` (seed `505`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_exl_2048/` (compiled from vendored C source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled`
- **Metric**: `e_score (2048 target-tile puzzle challenge)` (higher is better); continuous score
- **Baseline / Target**: `2812.0` (`ext_c_exl_2048_baseline_greedy_corner`) -> `8364` (`185` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_exl_2048","level_id":"midgame_scattered_s505","rng_seed":505,"actions":[...]}
```
- **Actions**: List of move dicts `{i, d, s, m, e}` (`d` in `{"U","D","L","R"}`) verified via source-compiled C11 `EXL/2048`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_c.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
