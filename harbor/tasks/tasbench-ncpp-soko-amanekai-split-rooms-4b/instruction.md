# Sokoban AmaneKai C++17 split_rooms_4b

Solve Sokoban level `split_rooms_4b` in at most `123` moves (lower is better; `solved == true` required) in source-compiled C++17 `sokoban-solver`.

## Spec
- **Task / Game**: `tasbench-ncpp-soko-amanekai-split-rooms-4b` | `ext_cpp_sokoban_amanekai` / `split_rooms_4b` (seed `0`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_cpp_sokoban_amanekai/` (compiled on demand from vendored C++ source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled` (`cpp_source_compiled`)
- **Metric**: `moves_to_solve` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `300.0` (`unsolved_bfs_baseline`) -> `123` (`123` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_cpp_sokoban_amanekai","level_id":"split_rooms_4b","rng_seed":0,"actions":[...]}
```
- **Actions**: List of single-character Sokoban move tokens in `{"u","d","l","r","U","D","L","R"}` live-replayed via source-compiled C++17 `driver.cpp`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_cpp.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
