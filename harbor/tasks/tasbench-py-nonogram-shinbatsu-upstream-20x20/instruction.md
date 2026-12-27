# Py Nonogram (shinbatsu): upstream_20x20

Resolve all cells matching the row and column Nonogram clues to earn the +1000 solve bonus. Level: `upstream_20x20` (seed 1808).

## Spec
- **Task / Game**: `tasbench-py-nonogram-shinbatsu-upstream-20x20` | `ext_py_nonogram_shinbatsu` / `upstream_20x20_tas` (seed `1808`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_nonogram_shinbatsu/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `cells_resolved_of_total (clear_bonus=+1000, +1_per_resolved_cell)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `51` (`baseline_single_pass_solve_lines`) -> `1400` (`400` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_nonogram_shinbatsu","level_id":"upstream_20x20_tas","rng_seed":1808,"actions":[...]}
```
- **Actions**: List of cell resolution dicts `{"i": int, "r": int, "c": int, "value": "#|X", ...}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
