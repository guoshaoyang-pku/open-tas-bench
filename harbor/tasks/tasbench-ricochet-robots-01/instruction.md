# Ricochet Robots Level-01 Optimal Move Count

Slide the target robot onto the goal cell in the minimum number of moves (lower is better).

## Spec
- **Task / Game**: `tasbench-ricochet-robots-01` | `ricochet_robots` / `rr-level-01` (seed `0`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/ricochet_robots.py` (`RicochetRobotsEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `slides` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1060.0` (`greedy_baseline`) -> `3.0` (`3` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ricochet_robots","level_id":"rr-level-01","rng_seed":0,"actions":[...]}
```
- **Actions**: List of `[robot_idx, dir]` pairs with `robot_idx` in `0..3` and `dir` in `{"U", "D", "L", "R"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
