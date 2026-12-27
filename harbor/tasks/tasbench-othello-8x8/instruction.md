# Othello 8x8 Disc Margin Optimization

Maximize final disc differential on the standard 8x8 Othello board vs fixed opponent.

## Spec
- **Task / Game**: `tasbench-othello-8x8` | `othello` / `standard-8x8` (seed `0`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/othello.py` (`OthelloEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Disc Diff (Black - White)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`random_baseline`) -> `52.0` (`31` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"othello","level_id":"standard-8x8","rng_seed":0,"actions":[...]}
```
- **Actions**: List of `[row, col]` move coordinates (`0<=row,col<8`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
