# Baislicka C UCI WAC-Hard-10 (d13)

Maximize tactical chess positions solved (`8/10`) at fixed depth `13` via precompiled arm64 `ext_c_chess_baislicka_wac_d14`.

## Spec
- **Task / Game**: `tasbench-ncpp-baislicka-wac-d13` | `ext_c_chess_baislicka_wac_d14` / `wac-hard-10-v1` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_chess_baislicka/bin/baislicka` (shared precompiled arm64 native binary) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `precompiled_arm64_binary` (`c_precompiled`)
- **Metric**: `tactics_solved_of_10` (higher is better); continuous score
- **Baseline / Target**: `0.0` (`zero_solved_baseline`) -> `8` (`93033020` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_chess_baislicka_wac_d14","level_id":"wac-hard-10-v1","rng_seed":42,"actions":[...]}
```
- **Actions**: List of 10 tactical UCI result tokens `"<pos_id>:<bestmove>:<cp|mate>=<val>:n=<nodes>:ok=<0|1>"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_cpp.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
