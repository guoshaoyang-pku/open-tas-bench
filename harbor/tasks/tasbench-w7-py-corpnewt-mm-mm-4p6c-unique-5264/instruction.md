# CorpNewt Mastermind (mm_4p6c_unique_5264)

Deduce the 4-peg secret code in mm_4p6c_unique_5264 in minimum guesses using unmodified upstream Mastermind.check_guess.

## Spec
- **Task / Game**: `tasbench-w7-py-corpnewt-mm-mm-4p6c-unique-5264` | `ext_py_corpnewt_mastermind` / `mm_4p6c_unique_5264_tas_solver` (seed `0`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_corpnewt_mastermind/` via `harbor/runtime/py_ext_wave7.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `guesses_to_solve (lower is better; 1..10=solved, 11=failed)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `7.0` (`baseline_first_consistent`) -> `5` (`5` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_corpnewt_mastermind","level_id":"mm_4p6c_unique_5264_tas_solver","rng_seed":0,"actions":[...]}
```
- **Actions**: JSON list of turn dicts `{"turn":k,"guess":[c1,c2,c3,c4],"black":b,"white":w,"feedback":"bBwW"}` (or 4-int guess arrays).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
