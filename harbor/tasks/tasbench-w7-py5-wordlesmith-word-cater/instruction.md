# ext_py_wordlesmith (word_cater)

Solve/optimize ext_py_wordlesmith scenario `word_cater` to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-py5-wordlesmith-word-cater` | `ext_py_wordlesmith` / `word_cater_tas_solver` (seed `0`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_wordlesmith/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `guesses_to_solve (lower is better; 1..6=solved, 7=failed)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `4.0` (`baseline_first_consistent`) -> `3` (`3` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_wordlesmith","level_id":"word_cater_tas_solver","rng_seed":0,"actions":[...]}
```
- **Actions**: Five-letter uppercase/lowercase Wordle guess strings.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
