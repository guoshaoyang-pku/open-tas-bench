# SoloEngine C++ NNUE Canonical-10 (d16)

Maximize tactical chess positions solved (`8/10`) at fixed depth `16` via precompiled arm64 `ext_cpp_soloengine_d16`.

## Spec
- **Task / Game**: `tasbench-ncpp-soloengine-d16` | `ext_cpp_soloengine_d16` / `canonical-10-tactical-endgame-v1` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_cpp_soloengine/bin/soloengine` (shared precompiled arm64 native binary) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `precompiled_arm64_binary` (`cpp_precompiled`)
- **Metric**: `tactics_solved_of_10` (higher is better); continuous score
- **Baseline / Target**: `6.0` (`soloengine_nnue_depth12`) -> `8` (`1134212` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_cpp_soloengine_d16","level_id":"canonical-10-tactical-endgame-v1","rng_seed":42,"actions":[...]}
```
- **Actions**: List of 10 tactical UCI result tokens `"<pos_id>:<bestmove>:<cp|mate>=<val>:n=<nodes>:ok=<0|1>"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_cpp.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
