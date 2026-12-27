# Py 2D Exact-Collision Billiards: s07_double_baffle_gauntlet

Pot target balls with exact-collision 2D billiards physics while avoiding scratches. Level: `s07_double_baffle_gauntlet` (seed 42).

## Spec
- **Task / Game**: `tasbench-py-billiards-s07-double-baffle-gauntlet` | `ext_py_billiards` / `s07_double_baffle_gauntlet` (seed `42`, `40 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_billiards/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Billiards score (1000 per target ball potted + pocket proximity bonus [0..100] - 300 scratch penalty; higher is better)` (higher is better); continuous score
- **Baseline / Target**: `-217.3666` (`baseline_straight_line`) -> `1100.0` (`1` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_billiards","level_id":"s07_double_baffle_gauntlet","rng_seed":42,"actions":[...]}
```
- **Actions**: List of shot dicts `{"angle_rad": float, "speed": float}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
