# Python Mastermind (classic_4p_6c_dups_triple)

Crack the hidden Mastermind code in classic_4p_6c_dups_triple in minimum guesses via unmodified upstream MastermindGameUtils.

## Spec
- **Task / Game**: `tasbench-w7-py-mastermind-classic-4p-6c-dups-triple` | `ext_py_mastermind` / `classic_4p_6c_dups_triple_tas` (seed `0`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_mastermind/` via `harbor/runtime/py_ext_wave7.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `guesses_to_solve (minimize guesses; exact secret match = solved)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `5.0` (`baseline_first_consistent`) -> `3` (`3` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_mastermind","level_id":"classic_4p_6c_dups_triple_tas","rng_seed":0,"actions":[...]}
```
- **Actions**: JSON list of turn dicts `{"turn":k,"guess":[...],"feedback":"..."}` (or integer guess arrays).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
