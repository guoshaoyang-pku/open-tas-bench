# Slitherlink 6x6 Single-Loop Deduction

Form the unique valid closed loop on the 6x6 Slitherlink grid with minimal edge toggles.

## Spec
- **Task / Game**: `tasbench-slitherlink-6x6` | `slitherlink` / `classic_6x6` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/slitherlink.py` (`SlitherlinkEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `final_score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`greedy_clue_fill_baseline`) -> `985.0` (`30` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"slitherlink","level_id":"classic_6x6","rng_seed":42,"actions":[...]}
```
- **Actions**: List of `[orient, r, c, val]` tuples (`orient in {"h","v"}`, `0<=r,c<=6`, `val in {0,1}`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
