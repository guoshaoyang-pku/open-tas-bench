# minesweeper (intermediate)

Optimize minesweeper level `intermediate` (seed 7) to match or beat the verified reference solution.

## Spec
- **Task / Game**: `tasbench-w7-env-minesweeper-intermediate` | `minesweeper` / `intermediate` (seed `7`, `1.0 Hz`)
- **Kernel**: `harness.envs.minesweeper` (`MinesweeperEnv`) via `harbor/runtime/evaluator.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `IOE (3BV/clicks)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`random_safe_baseline`) -> `0.8` (`65` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"minesweeper","level_id":"intermediate","rng_seed":7,"actions":[...]}
```
- **Actions**: List of `[op, row, col]` triples with `op` in `{"reveal", "flag", "chord"}` and `0<=row,col<9`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
