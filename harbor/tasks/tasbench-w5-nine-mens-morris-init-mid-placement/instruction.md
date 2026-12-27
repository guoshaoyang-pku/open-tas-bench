# Nine Men's Morris: init_mid_placement (seed 6102)

Maximize `morris_match_score (win=1000+10*mat_diff+speed_bonus, draw=500+10*mat_diff, loss=max(0,100+10*mat_diff))` on Nine Men's Morris level `init_mid_placement_tas` (seed 6102) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-nine-mens-morris-init-mid-placement` | `ext_py_nine_mens_morris` / `init_mid_placement_tas` (seed `6102`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_nine_mens_morris/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `morris_match_score (win=1000+10*mat_diff+speed_bonus, draw=500+10*mat_diff, loss=max(0,100+10*mat_diff))` (higher is better); continuous score
- **Baseline / Target**: `40.0` (`baseline_greedy_depth1`) -> `510` (`40` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_nine_mens_morris","level_id":"init_mid_placement_tas","rng_seed":6102,"actions":[...]}
```
- **Actions**: Nine Men's Morris placement/slide/fly/capture action tokens.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
