# Sokoban Microban-01 Shortest Push Path

Push all boxes onto goals on Microban-01 in as few moves as possible (lower score is better).

## Spec
- **Task / Game**: `tasbench-sokoban-microban-01` | `sokoban` / `microban-01` (seed `0`, `0.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/env_sokoban.py` (`EnvSokoban`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `moves (solved: lower is better)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `10120.0` (`greedy_baseline`) -> `33.0` (`33` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"sokoban","level_id":"microban-01","rng_seed":0,"actions":[...]}
```
- **Actions**: List of step direction strings in `{"U", "D", "L", "R"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
