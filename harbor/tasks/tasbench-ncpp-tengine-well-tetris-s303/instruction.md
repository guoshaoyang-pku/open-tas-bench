# Tengine Tetris C11 well_tetris_s303

Clear at least `32` lines within `100` pieces on 4-row stack with right-column well (seed 303) (`well_tetris_s303`) in source-compiled C11 `tengine`.

## Spec
- **Task / Game**: `tasbench-ncpp-tengine-well-tetris-s303` | `ext_c_tengine_tetris` / `well_tetris_s303` (seed `303`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_tengine_tetris/` (compiled on demand from vendored C source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled` (`c_source_compiled`)
- **Metric**: `lines_cleared (target-based Tetris line-clear challenge)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `4.0` (`ext_c_tengine_tetris_baseline_greedy_height`) -> `32` (`75` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_tengine_tetris","level_id":"well_tetris_s303","rng_seed":303,"actions":[...]}
```
- **Actions**: List of piece placement dicts `{i, piece, rot, x, y, cleared, score, lines}` verified via source-compiled C11 `tengine`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_cpp.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
