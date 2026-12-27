# Py Minesweeper (cash): dense_8x8_m14_s404

Maximize revealed safe cells and clear the deterministic Minesweeper board cleanly. Level: `dense_8x8_m14_s404` (seed 404).

## Spec
- **Task / Game**: `tasbench-py-minesweeper-cash-dense-8x8-m14-s404` | `ext_py_minesweeper_cash` / `dense_8x8_m14_s404_tas` (seed `404`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_minesweeper_cash/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `safe_cells_revealed (clear_bonus=+1000, +1_per_safe_cell)` (higher is better); continuous score
- **Baseline / Target**: `2` (`baseline_single_cell_inference`) -> `48` (`26` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_minesweeper_cash","level_id":"dense_8x8_m14_s404_tas","rng_seed":404,"actions":[...]}
```
- **Actions**: List of `{"x": int, "y": int}` cell-reveal dicts.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
