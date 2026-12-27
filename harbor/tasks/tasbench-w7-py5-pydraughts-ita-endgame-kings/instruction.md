# ext_py_pydraughts (ita_endgame_kings)

Solve/optimize ext_py_pydraughts scenario `ita_endgame_kings` to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-py5-pydraughts-ita-endgame-kings` | `ext_py_pydraughts` / `ita_endgame_kings_tas` (seed `6408`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_pydraughts/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `draughts_match_score (win=1000+10*mat_diff+speed_bonus, draw=500+10*mat_diff, loss=max(0,100+10*mat_diff))` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `100.0` (`baseline_greedy_depth1`) -> `1133` (`7` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_pydraughts","level_id":"ita_endgame_kings_tas","rng_seed":6408,"actions":[...]}
```
- **Actions**: PyDraughts move notation strings per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
