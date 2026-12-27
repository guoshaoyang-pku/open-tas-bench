# Py Nonogram (shinbatsu): lighthouse_12x12

Resolve all cells matching the row and column Nonogram clues to earn the +1000 solve bonus. Level: `lighthouse_12x12` (seed 1707).

## Spec
- **Task / Game**: `tasbench-py-nonogram-shinbatsu-lighthouse-12x12` | `ext_py_nonogram_shinbatsu` / `lighthouse_12x12_tas` (seed `1707`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_nonogram_shinbatsu/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `cells_resolved_of_total (clear_bonus=+1000, +1_per_resolved_cell)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `120` (`baseline_single_pass_solve_lines`) -> `1144` (`144` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_nonogram_shinbatsu","level_id":"lighthouse_12x12_tas","rng_seed":1707,"actions":[...]}
```
- **Actions**: List of cell resolution dicts `{"i": int, "r": int, "c": int, "value": "#|X", ...}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
