# Sudoku Hard 9x9 Exact Constraint Solve

Solve the hard 9x9 Sudoku puzzle with zero rule conflicts and minimal placements.

## Spec
- **Task / Game**: `tasbench-sudoku-hard-9x9` | `sudoku` / `hard_9x9` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/sudoku.py` (`SudokuEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `final_score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-276.0` (`naive_fill_baseline`) -> `994.0` (`60` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"sudoku","level_id":"hard_9x9","rng_seed":42,"actions":[...]}
```
- **Actions**: List of `[row, col, digit]` triples (`0<=row,col<9`, `digit in 1..9`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
