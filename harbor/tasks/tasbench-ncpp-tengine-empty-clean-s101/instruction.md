# Tengine Tetris C11 empty_clean_s101

Clear at least `32` lines within `100` pieces on Empty 10x20 board (seed 101) (`empty_clean_s101`) in source-compiled C11 `tengine`.

## Spec
- **Task / Game**: `tasbench-ncpp-tengine-empty-clean-s101` | `ext_c_tengine_tetris` / `empty_clean_s101` (seed `101`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_tengine_tetris/` (compiled on demand from vendored C source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled` (`c_source_compiled`)
- **Metric**: `lines_cleared (target-based Tetris line-clear challenge)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `30.0` (`ext_c_tengine_tetris_tas_dellacherie_beam2`) -> `32` (`95` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_tengine_tetris","level_id":"empty_clean_s101","rng_seed":101,"actions":[...]}
```
- **Actions**: List of piece placement dicts `{i, piece, rot, x, y, cleared, score, lines}` verified via source-compiled C11 `tengine`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_cpp.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
