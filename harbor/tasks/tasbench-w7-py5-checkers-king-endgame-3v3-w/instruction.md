# ext_py_checkers (king_endgame_3v3_w)

Solve/optimize ext_py_checkers scenario `king_endgame_3v3_w` to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-py5-checkers-king-endgame-3v3-w` | `ext_py_checkers` / `king_endgame_3v3_w_tas` (seed `0`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_checkers/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `win_margin_score (win: 200+15*margin-plies, draw: 15*margin, loss: -200+15*margin+plies)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-15.0` (`baseline_greedy_d1`) -> `238` (`7` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_checkers","level_id":"king_endgame_3v3_w_tas","rng_seed":0,"actions":[...]}
```
- **Actions**: Checkers move strings (origin-destination / capture chains) per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
