# PvZ Micro Last Stand Economy Defense

Survive the Last Stand assault on a fixed sun budget with high remaining sun and zero breaches.

## Spec
- **Task / Game**: `tasbench-pvz-micro-last-stand` | `pvz_micro` / `last_stand` (seed `42`, `10 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/pvz_micro.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `520.0` (`baseline_peashooter`) -> `2755.0` (`570` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"pvz_micro","level_id":"last_stand","rng_seed":42,"actions":[...]}
```
- **Actions**: List of placement dicts `{tick, plant, row, col}` (`0<=row<5`, `0<=col<9`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
