# Mastermind Minimax Code-Breaking

Crack the hidden 4-peg Mastermind code in the fewest guesses (lower is better).

## Spec
- **Task / Game**: `tasbench-mastermind-seed0` | `mastermind` / `seed-0` (seed `0`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/mastermind.py` (`EnvMastermind`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Guesses to crack (lower is better; Knuth max <= 5)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `50.0` (`random_guess_baseline`) -> `4.0` (`4` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"mastermind","level_id":"seed-0","rng_seed":0,"actions":[...]}
```
- **Actions**: List of 4-peg color guesses `[c0, c1, c2, c3]` with each peg in `0..5`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
