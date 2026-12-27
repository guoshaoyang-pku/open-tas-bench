# Native C++ Connect4-AI 10-Position Tactical Suite (d6)

Solve all 10 Connect Four tactical positions via native C++ `connect4_bench` at depth 6.

## Spec
- **Task / Game**: `tasbench-cpp-connect4-puzzles-d6` | `ext_cpp_connect4_ai` / `tactical-puzzles-10-d6` (seed `42`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_cpp_connect4_ai/bin/connect4_bench` (shared native binary) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `precompiled_arm64_binary`
- **Metric**: `puzzles_passed` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`zero_solved_baseline`) -> `10` (`10` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_cpp_connect4_ai","level_id":"tactical-puzzles-10-d6","rng_seed":42,"actions":[...]}
```
- **Actions**: List of 10 column integers in `0..6` verified against `connect4_bench puzzles 6`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_c.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
