# EXL/2048 C11 Classic 512 Expectimax

Maximize deterministic 2048 score on scenario `classic_512_sprint_s808` in source-compiled C11 `EXL/2048`.

## Spec
- **Task / Game**: `tasbench-c-exl2048-classic-512` | `ext_c_exl_2048` / `classic_512_sprint_s808` (seed `808`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_exl_2048/` (compiled from vendored C source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled`
- **Metric**: `e_score (2048 target-tile puzzle challenge)` (higher is better); continuous score
- **Baseline / Target**: `1292.0` (`ext_c_exl_2048_baseline_greedy_corner`) -> `4076` (`249` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_exl_2048","level_id":"classic_512_sprint_s808","rng_seed":808,"actions":[...]}
```
- **Actions**: List of move dicts `{i, d, s, m, e}` (`d` in `{"U","D","L","R"}`) verified via source-compiled C11 `EXL/2048`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_c.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
