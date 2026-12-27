# Minesweeper Beginner 3BV/IOE Clear

Clear the 9x9 deterministic Minesweeper board (seed 42) while maximizing IOE (3BV / clicks).

## Spec
- **Task / Game**: `tasbench-minesweeper-beginner` | `minesweeper` / `beginner` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/minesweeper.py` (`MinesweeperEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `IOE (3BV/clicks)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`random_safe_baseline`) -> `0.857143` (`21` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"minesweeper","level_id":"beginner","rng_seed":42,"actions":[...]}
```
- **Actions**: List of `[op, row, col]` triples with `op` in `{"reveal", "flag", "chord"}` and `0<=row,col<9`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
