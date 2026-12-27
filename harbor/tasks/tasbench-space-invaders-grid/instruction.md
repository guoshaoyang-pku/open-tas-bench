# Space Invaders Micro 8x4 Formation Clear

Clear all 32 invaders in the 8x4 formation without taking lethal hits (seed 42).

## Spec
- **Task / Game**: `tasbench-space-invaders-grid` | `space_invaders_micro` / `grid-8x4` (seed `42`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/space_invaders_micro.py` (`SpaceInvadersMicroEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `aliens_cleared` (higher is better); continuous score
- **Baseline / Target**: `4.0` (`sweep_baseline`) -> `32.0` (`785` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"space_invaders_micro","level_id":"grid-8x4","rng_seed":42,"actions":[...]}
```
- **Actions**: List of tokens in `{"left","right","fire","left_fire","right_fire","noop"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
