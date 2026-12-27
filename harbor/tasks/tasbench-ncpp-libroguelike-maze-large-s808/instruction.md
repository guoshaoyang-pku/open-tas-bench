# Libroguelike C99 maze_large_s808

Reach the goal tile with maximal navigation efficiency score (`1500 - steps`) on 79x31 perfect BFS maze (`maze_large_s808`) in source-compiled C99 `libroguelike`.

## Spec
- **Task / Game**: `tasbench-ncpp-libroguelike-maze-large-s808` | `ext_c_libroguelike` / `maze_large_s808` (seed `808`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_libroguelike/` (compiled on demand from vendored C source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled` (`c_source_compiled`)
- **Metric**: `nav_efficiency_score (max_steps - steps if solved, else 0)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`ext_c_libroguelike_baseline_greedy_manhattan`) -> `1284` (`216` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_libroguelike","level_id":"maze_large_s808","rng_seed":808,"actions":[...]}
```
- **Actions**: List of cardinal move strings (`"N"`, `"S"`, `"E"`, `"W"`) navigating from start to goal in source-compiled C99 `libroguelike`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_cpp.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
