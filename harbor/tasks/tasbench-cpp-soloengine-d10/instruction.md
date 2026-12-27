# SoloEngine C++ NNUE UCI Chess Canonical-10 (d10)

Maximize tactical chess positions solved via native C++ NNUE UCI engine `ext_cpp_soloengine` at fixed depth 10.

## Spec
- **Task / Game**: `tasbench-cpp-soloengine-d10` | `ext_cpp_soloengine` / `canonical-10-tactical-endgame-v1` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_cpp_soloengine/` (shared native UCI binary) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `precompiled_arm64_binary`
- **Metric**: `tactics_solved_of_10` (higher is better); continuous score
- **Baseline / Target**: `0.0` (`soloengine_nnue_depth2`) -> `5` (`176815` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_cpp_soloengine","level_id":"canonical-10-tactical-endgame-v1","rng_seed":42,"actions":[...]}
```
- **Actions**: List of tactical UCI result tokens `"<pos_id>:<bestmove>:<cp|mate>=<val>:n=<nodes>:ok=<0|1>"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_c.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
