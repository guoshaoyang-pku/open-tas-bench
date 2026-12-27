# Hashi Bridges 7x7 Constraint Deduction

Connect all islands on the 7x7 Hashiwokakero grid with zero crossings and minimal moves.

## Spec
- **Task / Game**: `tasbench-hashi-bridges-7x7` | `hashi_bridges` / `classic_7x7` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/hashi_bridges.py` (`HashiBridgesEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `final_score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `167.0` (`greedy_edge_order_baseline`) -> `992.0` (`16` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"hashi_bridges","level_id":"classic_7x7","rng_seed":42,"actions":[...]}
```
- **Actions**: List of `[edge_index, bridge_count]` pairs (`0<=edge_index<19`, `bridge_count in 0..2`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
