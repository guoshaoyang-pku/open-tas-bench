# Kakuro Micro 5x5 Exact Arithmetic Deduction

Solve the 5x5 Kakuro cross-sum puzzle with zero clue violations and minimal moves.

## Spec
- **Task / Game**: `tasbench-kakuro-micro-5x5` | `kakuro_micro` / `micro_5x5` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/kakuro_micro.py` (`KakuroMicroEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `final_score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `18.4` (`greedy_first_fit_baseline`) -> `991.0` (`18` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"kakuro_micro","level_id":"micro_5x5","rng_seed":42,"actions":[...]}
```
- **Actions**: List of `[row, col, digit]` triples (`0<=row,col<5`, `digit in 1..9`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
