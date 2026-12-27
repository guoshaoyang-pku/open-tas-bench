# Tengine Tetris C11 tight_garbage_s808

Clear at least `21` lines within `100` pieces on 11-row dense high-pressure garbage stack (seed 808) (`tight_garbage_s808`) in source-compiled C11 `tengine`.

## Spec
- **Task / Game**: `tasbench-ncpp-tengine-tight-garbage-s808` | `ext_c_tengine_tetris` / `tight_garbage_s808` (seed `808`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_tengine_tetris/` (compiled on demand from vendored C source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled` (`c_source_compiled`)
- **Metric**: `lines_cleared (target-based Tetris line-clear challenge)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `20.0` (`ext_c_tengine_tetris_baseline_greedy_height`) -> `21` (`40` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_tengine_tetris","level_id":"tight_garbage_s808","rng_seed":808,"actions":[...]}
```
- **Actions**: List of piece placement dicts `{i, piece, rot, x, y, cleared, score, lines}` verified via source-compiled C11 `tengine`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_cpp.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
