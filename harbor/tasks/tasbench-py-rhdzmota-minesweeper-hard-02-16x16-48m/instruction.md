# Py Minesweeper (rhdzmota): hard_02_16x16_48m

Reveal all safe cells on the deterministic Minesweeper board without hitting a mine. Level: `hard_02_16x16_48m` (seed 808).

## Spec
- **Task / Game**: `tasbench-py-rhdzmota-minesweeper-hard-02-16x16-48m` | `ext_py_rhdzmota_minesweeper` / `hard_02_16x16_48m` (seed `808`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_rhdzmota_minesweeper/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `safe_cells_revealed` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `22` (`baseline_single_cell_rule`) -> `208` (`159` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_rhdzmota_minesweeper","level_id":"hard_02_16x16_48m","rng_seed":808,"actions":[...]}
```
- **Actions**: List of `[op, row, col]` triples with `op` in `{"R", "F", "U"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
