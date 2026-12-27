# ice_maze (ice-03)

Optimize ice_maze level `ice-03` (seed 0) to match or beat the verified reference solution.

## Spec
- **Task / Game**: `tasbench-w7-env-ice-maze-ice-03` | `ice_maze` / `ice-03` (seed `0`, `1.0 Hz`)
- **Kernel**: `harness.envs.ice_maze` (`IceMazeEnv`) via `harbor/runtime/evaluator.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `slides` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `9.0` (`greedy_baseline`) -> `7.0` (`7` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ice_maze","level_id":"ice-03","rng_seed":0,"actions":[...]}
```
- **Actions**: List of slide directions in `{"U","D","L","R"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
