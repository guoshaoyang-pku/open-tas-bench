# Checkers Micro 6x6 Endgame Alpha-Beta Win

Win the deterministic 6x6 checkers endgame rapidly with maximum material margin (seed 42).

## Spec
- **Task / Game**: `tasbench-checkers-endgame-6x6` | `checkers_micro` / `endgame_6x6` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/checkers_micro.py` (`CheckersMicroEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `final_score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-140.0` (`random_baseline`) -> `1131.0` (`9` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"checkers_micro","level_id":"endgame_6x6","rng_seed":42,"actions":[...]}
```
- **Actions**: List of move path strings `"r0,c0->r1,c1[->r2,c2...]"` on the 6x6 board.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
