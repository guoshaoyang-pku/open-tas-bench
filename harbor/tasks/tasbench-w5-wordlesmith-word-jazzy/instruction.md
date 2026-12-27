# Wordlesmith: word_jazzy (seed 0)

Minimize `guesses_to_solve (lower is better; 1..6=solved, 7=failed)` on Wordlesmith level `word_jazzy_tas_solver` (seed 0) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-wordlesmith-word-jazzy` | `ext_py_wordlesmith` / `word_jazzy_tas_solver` (seed `0`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_wordlesmith/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `guesses_to_solve (lower is better; 1..6=solved, 7=failed)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `7.0` (`baseline_first_consistent`) -> `5` (`5` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_wordlesmith","level_id":"word_jazzy_tas_solver","rng_seed":0,"actions":[...]}
```
- **Actions**: Five-letter uppercase/lowercase Wordle guess strings.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
