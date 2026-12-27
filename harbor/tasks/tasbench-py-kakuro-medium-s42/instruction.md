# Py Kakuro Sum-Crossword: medium_s42

Fill every Kakuro cell satisfying all horizontal/vertical sum and uniqueness clues. Level: `medium_s42` (seed 42).

## Spec
- **Task / Game**: `tasbench-py-kakuro-medium-s42` | `ext_py_kakuro` / `medium_s42_tas` (seed `42`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_kakuro/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `cells_placed_of_empty (clear_bonus=+1000, +1_per_valid_placement)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `2` (`baseline_upstream_arc_consistency`) -> `1015` (`15` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_kakuro","level_id":"medium_s42_tas","rng_seed":42,"actions":[...]}
```
- **Actions**: List of digit placement dicts `{"i": int, "r": int, "c": int, "value": 1..9, ...}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
