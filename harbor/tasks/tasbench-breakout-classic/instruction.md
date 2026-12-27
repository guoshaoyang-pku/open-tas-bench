# Breakout Classic 5x10 Brick Clear

Clear the 5x10 deterministic Breakout brick wall with high efficiency and zero life loss (seed 42).

## Spec
- **Task / Game**: `tasbench-breakout-classic` | `breakout` / `classic-5x10` (seed `42`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/breakout.py` (`BreakoutEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `660.0` (`track_ball_baseline`) -> `2813.0` (`4987` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"breakout","level_id":"classic-5x10","rng_seed":42,"actions":[...]}
```
- **Actions**: List of paddle commands in `{"L","N","R"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
