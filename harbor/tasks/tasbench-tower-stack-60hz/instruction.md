# Tower Stack 60 Hz Phase-Lock Timing

Time swinging block releases at 60 Hz for center-aligned perfect stacks (seed 42).

## Spec
- **Task / Game**: `tasbench-tower-stack-60hz` | `tower_stack` / `pendulum-60hz` (seed `42`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/tower_stack.py` (`TowerStackEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `height_and_perfects_score` (higher is better); continuous score
- **Baseline / Target**: `500.0` (`naive_center_baseline`) -> `4070.0` (`6000` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"tower_stack","level_id":"pendulum-60hz","rng_seed":42,"actions":[...]}
```
- **Actions**: List of 60 Hz tokens in `{"N" (wait), "D" (drop)}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
