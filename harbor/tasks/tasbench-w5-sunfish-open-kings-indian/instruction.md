# Sunfish Chess: open_kings_indian (seed 107)

Maximize `centipawn_outcome_score (win: 10000+material_margin-plies, draw: material_margin, loss: -10000+material_margin+plies)` on Sunfish Chess level `open_kings_indian_tas_solver` (seed 107) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-sunfish-open-kings-indian` | `ext_py_sunfish` / `open_kings_indian_tas_solver` (seed `107`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_sunfish/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `centipawn_outcome_score (win: 10000+material_margin-plies, draw: material_margin, loss: -10000+material_margin+plies)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-11033.0` (`baseline_mtd_d1`) -> `11663` (`75` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_sunfish","level_id":"open_kings_indian_tas_solver","rng_seed":107,"actions":[...]}
```
- **Actions**: UCI-style chess move strings (e.g. `e2e4`) per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
