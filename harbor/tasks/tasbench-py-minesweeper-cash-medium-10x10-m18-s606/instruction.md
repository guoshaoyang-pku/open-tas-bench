# Py Minesweeper (cash): medium_10x10_m18_s606

Maximize revealed safe cells and clear the deterministic Minesweeper board cleanly. Level: `medium_10x10_m18_s606` (seed 606).

## Spec
- **Task / Game**: `tasbench-py-minesweeper-cash-medium-10x10-m18-s606` | `ext_py_minesweeper_cash` / `medium_10x10_m18_s606_tas` (seed `606`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_minesweeper_cash/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `safe_cells_revealed (clear_bonus=+1000, +1_per_safe_cell)` (higher is better); continuous score
- **Baseline / Target**: `65` (`baseline_single_cell_inference`) -> `1082` (`39` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_minesweeper_cash","level_id":"medium_10x10_m18_s606_tas","rng_seed":606,"actions":[...]}
```
- **Actions**: List of `{"x": int, "y": int}` cell-reveal dicts.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
