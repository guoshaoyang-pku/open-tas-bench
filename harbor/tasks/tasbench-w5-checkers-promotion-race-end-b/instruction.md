# Checkers: promotion_race_end_b (seed 0)

Maximize `win_margin_score (win: 200+15*margin-plies, draw: 15*margin, loss: -200+15*margin+plies)` on Checkers level `promotion_race_end_b_tas` (seed 0) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-checkers-promotion-race-end-b` | `ext_py_checkers` / `promotion_race_end_b_tas` (seed `0`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_checkers/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `win_margin_score (win: 200+15*margin-plies, draw: 15*margin, loss: -200+15*margin+plies)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-223.0` (`baseline_greedy_d1`) -> `249` (`11` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_checkers","level_id":"promotion_race_end_b_tas","rng_seed":0,"actions":[...]}
```
- **Actions**: Checkers move strings (origin-destination / capture chains) per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
