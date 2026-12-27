# mastermind (seed-2)

Optimize mastermind level `seed-2` (seed 2) to match or beat the verified reference solution.

## Spec
- **Task / Game**: `tasbench-w7-env-mastermind-seed-2` | `mastermind` / `seed-2` (seed `2`, `1.0 Hz`)
- **Kernel**: `harness.envs.mastermind` (`EnvMastermind`) via `harbor/runtime/evaluator.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Guesses to crack (lower is better; Knuth max <= 5)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `50.0` (`random_guess_baseline`) -> `4.0` (`4` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"mastermind","level_id":"seed-2","rng_seed":2,"actions":[...]}
```
- **Actions**: List of 4-peg color guesses `[c0, c1, c2, c3]` with each peg in `0..5`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
