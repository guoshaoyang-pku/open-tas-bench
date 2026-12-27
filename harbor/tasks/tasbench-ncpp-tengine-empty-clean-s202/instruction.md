# Tengine Tetris C11 empty_clean_s202

Clear at least `30` lines within `100` pieces on Empty 10x20 board (seed 202) (`empty_clean_s202`) in source-compiled C11 `tengine`.

## Spec
- **Task / Game**: `tasbench-ncpp-tengine-empty-clean-s202` | `ext_c_tengine_tetris` / `empty_clean_s202` (seed `202`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_tengine_tetris/` (compiled on demand from vendored C source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled` (`c_source_compiled`)
- **Metric**: `lines_cleared (target-based Tetris line-clear challenge)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `18.0` (`ext_c_tengine_tetris_baseline_greedy_height`) -> `30` (`76` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_tengine_tetris","level_id":"empty_clean_s202","rng_seed":202,"actions":[...]}
```
- **Actions**: List of piece placement dicts `{i, piece, rot, x, y, cleared, score, lines}` verified via source-compiled C11 `tengine`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_cpp.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
