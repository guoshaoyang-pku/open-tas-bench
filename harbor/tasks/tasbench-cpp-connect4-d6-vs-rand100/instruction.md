# Native C++ Connect4-AI d6 vs Random (seed 100)

Achieve a verified Player-1 win (+1.0) in `Native C++ Connect4-AI d6 vs Random (seed 100)` on native C++ `connect4_bench`.

## Spec
- **Task / Game**: `tasbench-cpp-connect4-d6-vs-rand100` | `ext_cpp_connect4_ai` / `ai-d6-vs-random-d0-s100` (seed `100`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_cpp_connect4_ai/bin/connect4_bench` (shared native binary) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `precompiled_arm64_binary`
- **Metric**: `p1_outcome_score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-1.0` (`loss_baseline`) -> `1` (`7` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_cpp_connect4_ai","level_id":"ai-d6-vs-random-d0-s100","rng_seed":100,"actions":[...]}
```
- **Actions**: List of alternating Connect-4 column integers in `0..6` verified against `connect4_bench`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_c.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
