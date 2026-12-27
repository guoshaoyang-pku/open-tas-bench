# Sokoban level_04 Optimal Clear

Push all boxes onto goals on Sokoban `level_04` (seed 42) to maximize clear score.

## Spec
- **Task / Game**: `tasbench-sokoban-ext-level-04` | `sokoban` / `level_04` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/sokoban.py` (`SokobanEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `final_score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-155.5` (`random_baseline`) -> `983.0` (`14` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"sokoban","level_id":"level_04","rng_seed":42,"actions":[...]}
```
- **Actions**: List of step direction strings in `{"U", "D", "L", "R"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
