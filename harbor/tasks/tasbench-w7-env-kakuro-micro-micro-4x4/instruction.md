# kakuro_micro (micro_4x4)

Optimize kakuro_micro level `micro_4x4` (seed 42) to match or beat the verified reference solution.

## Spec
- **Task / Game**: `tasbench-w7-env-kakuro-micro-micro-4x4` | `kakuro_micro` / `micro_4x4` (seed `42`, `1.0 Hz`)
- **Kernel**: `harness.envs.kakuro_micro` (`KakuroMicroEnv`) via `harbor/runtime/evaluator.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `final_score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `35.6` (`greedy_first_fit_baseline`) -> `994.0` (`12` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"kakuro_micro","level_id":"micro_4x4","rng_seed":42,"actions":[...]}
```
- **Actions**: List of `[row, col, digit]` triples (`0<=row,col<5`, `digit in 1..9`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
