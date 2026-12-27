# JS Sokobun Detour-Corner Move-Optimal Clear

Solve `lvl_03_detour_corner` on `ext_js_sokobun` in minimal moves (`10000 - total_moves`).

## Spec
- **Task / Game**: `tasbench-js-sokobun-detour` | `ext_js_sokobun` / `lvl_03_detour_corner` (seed `0`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_sokobun/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Move-optimal score (10000 - total_moves when solved; higher is better)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `9953` (`baseline_greedy_push_bfs`) -> `9979` (`21` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_sokobun","level_id":"lvl_03_detour_corner","rng_seed":0,"actions":[...]}
```
- **Actions**: List of direction characters in `{"U","D","L","R"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
