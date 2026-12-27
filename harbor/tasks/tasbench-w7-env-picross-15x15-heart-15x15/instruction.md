# picross_15x15 (heart_15x15)

Optimize picross_15x15 level `heart_15x15` (seed 42) to match or beat the verified reference solution.

## Spec
- **Task / Game**: `tasbench-w7-env-picross-15x15-heart-15x15` | `picross_15x15` / `heart_15x15` (seed `42`, `1.0 Hz`)
- **Kernel**: `harness.envs.picross_15x15` (`Picross15x15Env`) via `harbor/runtime/evaluator.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `final_score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `146.4` (`naive_row_left_pack_baseline`) -> `966.0` (`136` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"picross_15x15","level_id":"heart_15x15","rng_seed":42,"actions":[...]}
```
- **Actions**: List of `[row, col, val]` triples (`0<=row,col<15`, `val in {0,1}`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
