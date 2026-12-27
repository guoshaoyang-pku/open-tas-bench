# Quoridor C Central Wall Clash (Black)

Maximize match score (`-98` -> `45`) on 9x9 Quoridor scenario `Central Wall Clash (Black)` in source-compiled C `ipquoridor`.

## Spec
- **Task / Game**: `tasbench-ncpp-quoridor-central-wall-clash-black` | `ext_c_quoridor` / `central_wall_clash_black_tas` (seed `0`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_quoridor/` (compiled on demand from vendored C source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled` (`c_source_compiled`)
- **Metric**: `win_speed_score (win: 120-plies, draw: 0, loss: plies-120)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-98.0` (`greedy_shortest_path`) -> `45` (`75` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_quoridor","level_id":"central_wall_clash_black_tas","rng_seed":0,"actions":[...]}
```
- **Actions**: List of QTP ply dicts `{ply, player, role, cmd}` (`playmove`/`playwall`) live-replayed via source-compiled C `ipquoridor`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_cpp.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
