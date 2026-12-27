# Py Minesweeper (cash): small_7x7_m8_s202

Maximize revealed safe cells and clear the deterministic Minesweeper board cleanly. Level: `small_7x7_m8_s202` (seed 202).

## Spec
- **Task / Game**: `tasbench-py-minesweeper-cash-small-7x7-m8-s202` | `ext_py_minesweeper_cash` / `small_7x7_m8_s202_tas` (seed `202`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_minesweeper_cash/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `safe_cells_revealed (clear_bonus=+1000, +1_per_safe_cell)` (higher is better); continuous score
- **Baseline / Target**: `4` (`baseline_single_cell_inference`) -> `9` (`4` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_minesweeper_cash","level_id":"small_7x7_m8_s202_tas","rng_seed":202,"actions":[...]}
```
- **Actions**: List of `{"x": int, "y": int}` cell-reveal dicts.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
