# PyDraughts: ita_midgame_balanced (seed 6407)

Maximize `draughts_match_score (win=1000+10*mat_diff+speed_bonus, draw=500+10*mat_diff, loss=max(0,100+10*mat_diff))` on PyDraughts level `ita_midgame_balanced_tas` (seed 6407) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-pydraughts-ita-midgame-balanced` | `ext_py_pydraughts` / `ita_midgame_balanced_tas` (seed `6407`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_pydraughts/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `draughts_match_score (win=1000+10*mat_diff+speed_bonus, draw=500+10*mat_diff, loss=max(0,100+10*mat_diff))` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `30.0` (`baseline_greedy_depth1`) -> `1147` (`43` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_pydraughts","level_id":"ita_midgame_balanced_tas","rng_seed":6407,"actions":[...]}
```
- **Actions**: PyDraughts move notation strings per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
