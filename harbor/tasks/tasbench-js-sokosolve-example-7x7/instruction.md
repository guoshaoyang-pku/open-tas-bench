# JS Sokosolve Sokoban: example_7x7

Push all crates onto goals in minimal moves (`10000 - total_moves`). Level: `example_7x7` (seed 0).

## Spec
- **Task / Game**: `tasbench-js-sokosolve-example-7x7` | `ext_js_sokosolve` / `example_7x7` (seed `0`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_sokosolve/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Move-optimal score (10000 - total_moves when solved; higher is better)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `9951` (`baseline_upstream_gbfs`) -> `9979` (`21` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_sokosolve","level_id":"example_7x7","rng_seed":0,"actions":[...]}
```
- **Actions**: List of single-letter direction strings in `{"U", "D", "L", "R"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
