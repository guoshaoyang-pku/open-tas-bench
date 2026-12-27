# T-Rex Runner 60 Hz Desert Endurance

Survive cacti and pterodactyls at 60 Hz to maximize desert distance score (seed 42).

## Spec
- **Task / Game**: `tasbench-trex-runner-60hz` | `trex_runner` / `desert-60hz` (seed `42`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/trex_runner.py` (`TRexRunnerEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `distance` (higher is better); continuous score
- **Baseline / Target**: `1213.46` (`periodic_jump_baseline`) -> `48364.5` (`6000` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"trex_runner","level_id":"desert-60hz","rng_seed":42,"actions":[...]}
```
- **Actions**: List of 60 Hz commands in `{"N" (run), "J" (jump), "D" (duck)}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
