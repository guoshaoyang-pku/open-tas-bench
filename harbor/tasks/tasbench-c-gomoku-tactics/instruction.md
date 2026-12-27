# Native ANSI C Gomoku 6-Position Tactical Suite

Solve Standard Gomoku exact-5 tactical positions using the native C Gomocup engine (`ext_c_gomoku`).

## Spec
- **Task / Game**: `tasbench-c-gomoku-tactics` | `ext_c_gomoku` / `hard-tactical-v1` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_gomoku/bin/gomoku` (shared native binary) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `precompiled_arm64_binary`
- **Metric**: `tactics_solved_of_6` (higher is better); continuous score
- **Baseline / Target**: `0.0` (`naive_adjacent`) -> `4` (`6` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_gomoku","level_id":"hard-tactical-v1","rng_seed":42,"actions":[...]}
```
- **Actions**: List of 6 tactical position records `"<puzzle_id>:<x>,<y>:ok=<0|1>"` verified against `bin/gomoku`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_c.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
