# Minesweeper 10-Seed No-Guess Suite Clear

Clear all 10 deterministic no-guess 9x9 Minesweeper boards consecutively.

## Spec
- **Task / Game**: `tasbench-minesweeper-multi-seed` | `minesweeper_multi_seed` / `suite-10seeds-noguess` (seed `0`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/minesweeper_multi_seed.py` (`MinesweeperMultiSeedEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `boards_cleared` (higher is better); continuous score
- **Baseline / Target**: `0.0` (`naive_row_sweep_baseline`) -> `10.0` (`262` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"minesweeper_multi_seed","level_id":"suite-10seeds-noguess","rng_seed":0,"actions":[...]}
```
- **Actions**: List of `[op, row, col]` triples (`op in {"reveal","flag","chord"}`, `0<=row,col<9`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
