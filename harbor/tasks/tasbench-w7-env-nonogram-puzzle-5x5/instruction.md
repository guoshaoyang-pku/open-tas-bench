# nonogram (puzzle_5x5)

Optimize nonogram level `puzzle_5x5` (seed 42) to match or beat the verified reference solution.

## Spec
- **Task / Game**: `tasbench-w7-env-nonogram-puzzle-5x5` | `nonogram` / `puzzle_5x5` (seed `42`, `1.0 Hz`)
- **Kernel**: `harness/envs/nonogram.py` via `harbor/runtime/evaluator.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `final_score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-212.5` (`random_baseline`) -> `997.5` (`25` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"nonogram","level_id":"puzzle_5x5","rng_seed":42,"actions":[...]}
```
- **Actions**: List of `[row, col, val]` triples with `0<=row,col<10` and `val` in `{0, 1}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
