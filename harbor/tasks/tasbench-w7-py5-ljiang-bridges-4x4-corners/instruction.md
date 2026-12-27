# ext_py_ljiang_bridges (4x4_corners)

Solve/optimize ext_py_ljiang_bridges scenario `4x4_corners` to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-py5-ljiang-bridges-4x4-corners` | `ext_py_ljiang_bridges` / `4x4_corners_tas_solver` (seed `0`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_ljiang_bridges/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `bridges_score (solved_bonus=+100000, +1000*connected, +100*satisfied_islands, +10*bridges_placed, -min(conflicts,9999))` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `440.0` (`baseline_greedy`) -> `101440` (`4` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_ljiang_bridges","level_id":"4x4_corners_tas_solver","rng_seed":0,"actions":[...]}
```
- **Actions**: Bridge placement actions connecting island pairs.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
