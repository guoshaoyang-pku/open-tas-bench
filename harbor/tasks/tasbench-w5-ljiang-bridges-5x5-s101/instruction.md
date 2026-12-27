# Hashiwokakero / Bridges: 5x5_s101 (seed 101)

Maximize `bridges_score (solved_bonus=+100000, +1000*connected, +100*satisfied_islands, +10*bridges_placed, -min(conflicts,9999))` on Hashiwokakero / Bridges level `5x5_s101_tas_solver` (seed 101) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-ljiang-bridges-5x5-s101` | `ext_py_ljiang_bridges` / `5x5_s101_tas_solver` (seed `101`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_ljiang_bridges/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `bridges_score (solved_bonus=+100000, +1000*connected, +100*satisfied_islands, +10*bridges_placed, -min(conflicts,9999))` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `658.0` (`baseline_greedy`) -> `101870` (`7` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_ljiang_bridges","level_id":"5x5_s101_tas_solver","rng_seed":101,"actions":[...]}
```
- **Actions**: Bridge placement actions connecting island pairs.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
