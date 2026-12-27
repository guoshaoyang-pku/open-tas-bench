# ext_py_sunfish (open_italian)

Solve/optimize ext_py_sunfish scenario `open_italian` to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-py5-sunfish-open-italian` | `ext_py_sunfish` / `open_italian_tas_solver` (seed `101`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_sunfish/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `centipawn_outcome_score (win: 10000+material_margin-plies, draw: material_margin, loss: -10000+material_margin+plies)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `9438.0` (`baseline_mtd_d1`) -> `11807` (`101` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_sunfish","level_id":"open_italian_tas_solver","rng_seed":101,"actions":[...]}
```
- **Actions**: UCI-style chess move strings (e.g. `e2e4`) per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
