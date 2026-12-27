# Pentomino Solver C++11 8x8_four_corner_holes

Find a complete 12-piece exact tiling (100% coverage) of the 8x8 board with 4 corner holes (`8x8_four_corner_holes`) in source-compiled C++11 `pentomino-solver`.

## Spec
- **Task / Game**: `tasbench-ncpp-pentomino-8x8-four-corner-holes` | `ext_cpp_pentomino_solver` / `8x8_four_corner_holes__tas_exact_cover_dlx` (seed `1729`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_cpp_pentomino_solver/` (compiled on demand from vendored C++ source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled` (`cpp_source_compiled`)
- **Metric**: `cells_placed_pct` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `91.67` (`baseline_naive_backtrack`) -> `100.0` (`545` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_cpp_pentomino_solver","level_id":"8x8_four_corner_holes__tas_exact_cover_dlx","rng_seed":1729,"actions":[...]}
```
- **Actions**: List of 12 non-overlapping placement strings `"P<1..12>:o<orient>@(<row>,<col>)"` verified against `upstream_pieces.h` and source-compiled C++11 `pentomino-solver`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_cpp.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
