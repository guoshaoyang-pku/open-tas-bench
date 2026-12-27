# Nonogram 10x10 Exact Deduction

Deduce all 100 cells of the 10x10 Nonogram with zero errors.

## Spec
- **Task / Game**: `tasbench-nonogram-10x10` | `nonogram` / `puzzle_10x10` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/nonogram.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `final_score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-540.0` (`random_baseline`) -> `990.0` (`100` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"nonogram","level_id":"puzzle_10x10","rng_seed":42,"actions":[...]}
```
- **Actions**: List of `[row, col, val]` triples with `0<=row,col<10` and `val` in `{0, 1}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
