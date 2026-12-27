# PvZ Micro Day Wave Defense

Clear all Day Wave zombie waves while maximizing remaining sun and minimizing plant losses.

## Spec
- **Task / Game**: `tasbench-pvz-micro-day-wave` | `pvz_micro` / `day_wave` (seed `42`, `10 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/pvz_micro.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `120.0` (`baseline_peashooter`) -> `2695.0` (`624` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"pvz_micro","level_id":"day_wave","rng_seed":42,"actions":[...]}
```
- **Actions**: List of placement dicts `{tick, plant, row, col}` (`plant` in `sunflower|peashooter|snow_pea|wall_nut|potato_mine|cherry_bomb`, `0<=row<5`, `0<=col<9`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
