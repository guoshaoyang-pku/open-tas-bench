# ext_js_ricochet_robots (rr_01_corner_4)

Solve/optimize ext_js_ricochet_robots level `rr_01_corner_4` (seed 0) to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-js5-ricochet-robots-rr-01-corner-4` | `ext_js_ricochet_robots` / `rr_01_corner_4` (seed `0`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_ricochet_robots/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `moves_to_solve` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `6.0` (`baseline_greedy_dfs`) -> `4` (`4` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_ricochet_robots","level_id":"rr_01_corner_4","rng_seed":0,"actions":[...]}
```
- **Actions**: Robot slide tokens (`<color><dir>`) per step.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
