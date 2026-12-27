# Wordle-5 12-Word Entropy Deduction Suite

Solve all 12 hidden 5-letter target words in minimal total guesses (lower is better).

## Spec
- **Task / Game**: `tasbench-wordle-5-suite` | `wordle_5` / `public_suite_12` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/wordle_5.py` (`Wordle5Env`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `total_guesses` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `38.0` (`random_baseline`) -> `32.0` (`32` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"wordle_5","level_id":"public_suite_12","rng_seed":42,"actions":[...]}
```
- **Actions**: List of lowercase 5-letter English guess words across the 12-word suite.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
