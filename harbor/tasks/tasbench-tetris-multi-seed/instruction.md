# Tetris Multi-Seed 5-Seed 40-Line Suite

Maximize lines cleared across the 5-seed deterministic 40-line Tetris suite.

## Spec
- **Task / Game**: `tasbench-tetris-multi-seed` | `tetris_multi_seed` / `suite-5seeds-40l` (seed `0`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/tetris_multi_seed.py` (`TetrisMultiSeedEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `mean_lines_cleared` (higher is better); continuous score
- **Baseline / Target**: `0.0` (`random_placement_baseline`) -> `40.0` (`2168` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"tetris_multi_seed","level_id":"suite-5seeds-40l","rng_seed":0,"actions":[...]}
```
- **Actions**: List of Tetris input tokens across the 5-seed sprint suite.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
