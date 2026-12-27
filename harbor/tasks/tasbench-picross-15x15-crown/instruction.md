# Picross 15x15 Crown Exact Deduction

Solve the 15x15 Crown Picross puzzle with zero errors and minimal fill moves.

## Spec
- **Task / Game**: `tasbench-picross-15x15-crown` | `picross_15x15` / `crown_15x15` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/picross_15x15.py` (`Picross15x15Env`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `final_score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `136.0` (`naive_row_left_pack_baseline`) -> `965.0` (`140` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"picross_15x15","level_id":"crown_15x15","rng_seed":42,"actions":[...]}
```
- **Actions**: List of `[row, col, val]` triples (`0<=row,col<15`, `val in {0,1}`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
