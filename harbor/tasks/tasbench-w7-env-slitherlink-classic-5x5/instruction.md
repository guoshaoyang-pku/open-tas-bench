# slitherlink (classic_5x5)

Optimize slitherlink level `classic_5x5` (seed 42) to match or beat the verified reference solution.

## Spec
- **Task / Game**: `tasbench-w7-env-slitherlink-classic-5x5` | `slitherlink` / `classic_5x5` (seed `42`, `1.0 Hz`)
- **Kernel**: `harness.envs.slitherlink` (`SlitherlinkEnv`) via `harbor/runtime/evaluator.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `final_score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`greedy_clue_fill_baseline`) -> `986.0` (`28` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"slitherlink","level_id":"classic_5x5","rng_seed":42,"actions":[...]}
```
- **Actions**: List of `[orient, r, c, val]` tuples (`orient in {"h","v"}`, `0<=r,c<=6`, `val in {0,1}`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
