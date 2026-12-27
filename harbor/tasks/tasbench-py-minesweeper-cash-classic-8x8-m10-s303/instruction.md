# Py Minesweeper (cash): classic_8x8_m10_s303

Maximize revealed safe cells and clear the deterministic Minesweeper board cleanly. Level: `classic_8x8_m10_s303` (seed 303).

## Spec
- **Task / Game**: `tasbench-py-minesweeper-cash-classic-8x8-m10-s303` | `ext_py_minesweeper_cash` / `classic_8x8_m10_s303_tas` (seed `303`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_minesweeper_cash/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `safe_cells_revealed (clear_bonus=+1000, +1_per_safe_cell)` (higher is better); continuous score
- **Baseline / Target**: `10` (`baseline_single_cell_inference`) -> `1054` (`26` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_minesweeper_cash","level_id":"classic_8x8_m10_s303_tas","rng_seed":303,"actions":[...]}
```
- **Actions**: List of `{"x": int, "y": int}` cell-reveal dicts.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
