# ext_py_nine_mens_morris (fly_black_advantage)

Solve/optimize ext_py_nine_mens_morris scenario `fly_black_advantage` to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-py5-nine-mens-morris-fly-black-advantage` | `ext_py_nine_mens_morris` / `fly_black_advantage_tas` (seed `6107`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_nine_mens_morris/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `morris_match_score (win=1000+10*mat_diff+speed_bonus, draw=500+10*mat_diff, loss=max(0,100+10*mat_diff))` (higher is better); continuous score
- **Baseline / Target**: `90.0` (`baseline_greedy_depth1`) -> `500` (`15` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_nine_mens_morris","level_id":"fly_black_advantage_tas","rng_seed":6107,"actions":[...]}
```
- **Actions**: Nine Men's Morris placement/slide/fly/capture action tokens.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
