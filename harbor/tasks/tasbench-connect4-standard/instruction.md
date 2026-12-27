# Connect4 6x7 Deterministic Win vs Fixed Opponent

Defeat the deterministic Connect4 opponent on the standard 6x7 board in minimal moves (seed 42).

## Spec
- **Task / Game**: `tasbench-connect4-standard` | `connect4` / `standard_6x7` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/connect4.py` (`Connect4Env`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `final_score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-992.0` (`random_baseline`) -> `993.0` (`7` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"connect4","level_id":"standard_6x7","rng_seed":42,"actions":[...]}
```
- **Actions**: List of column indices in `0..6`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
