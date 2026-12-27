# Othello (Esgrove): oth_diag_center (seed 6712)

Maximize `othello_match_score (win=1000+disk_diff, draw=500, loss=max(0,100+disk_diff))` on Othello (Esgrove) level `oth_diag_center_tas_solver` (seed 6712) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-esgrove-othello-oth-diag-center` | `ext_py_esgrove_othello` / `oth_diag_center_tas_solver` (seed `6712`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_esgrove_othello/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `othello_match_score (win=1000+disk_diff, draw=500, loss=max(0,100+disk_diff))` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `46.0` (`baseline_greedy_flips`) -> `1014` (`56` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_esgrove_othello","level_id":"oth_diag_center_tas_solver","rng_seed":6712,"actions":[...]}
```
- **Actions**: Othello square coordinates / pass actions per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
