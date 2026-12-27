# Native C++ Othello 8x8 Greedy vs Easy AI

Beat the seeded random baseline disc differential (-38) on 8x8 `othello_cli`.

## Spec
- **Task / Game**: `tasbench-cpp-othello-8x8-greedy` | `ext_cpp_othello` / `8x8-greedy-vs-upstream-easy` (seed `42`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_cpp_othello/bin/othello_cli` (shared native binary) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `precompiled_arm64_binary`
- **Metric**: `disc_diff (black - white)` (higher is better); continuous score
- **Baseline / Target**: `-38.0` (`random_seeded`) -> `-4` (`64` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_cpp_othello","level_id":"8x8-greedy-vs-upstream-easy","rng_seed":42,"actions":[...]}
```
- **Actions**: List of turn dicts `{ply, turn, side, policy, move, ...}` verified against native C++ `othello_cli`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_c.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
