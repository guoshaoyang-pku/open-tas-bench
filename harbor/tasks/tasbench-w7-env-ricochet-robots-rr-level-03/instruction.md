# ricochet_robots (rr-level-03)

Optimize ricochet_robots level `rr-level-03` (seed 0) to match or beat the verified reference solution.

## Spec
- **Task / Game**: `tasbench-w7-env-ricochet-robots-rr-level-03` | `ricochet_robots` / `rr-level-03` (seed `0`, `1.0 Hz`)
- **Kernel**: `harness.envs.ricochet_robots` (`RicochetRobotsEnv`) via `harbor/runtime/evaluator.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `slides` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1060.0` (`greedy_baseline`) -> `5.0` (`5` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ricochet_robots","level_id":"rr-level-03","rng_seed":0,"actions":[...]}
```
- **Actions**: List of `[robot_idx, dir]` pairs with `robot_idx` in `0..3` and `dir` in `{"U", "D", "L", "R"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
