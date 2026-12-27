# Ricochet Robots: rr_06_upstream_default_8 (seed 0)

Minimize `moves_to_solve` on Ricochet Robots level `rr_06_upstream_default_8` (seed 0) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-ricochet-robots-rr-06-upstream-default-8` | `ext_js_ricochet_robots` / `rr_06_upstream_default_8` (seed `0`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_ricochet_robots/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `moves_to_solve` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `999.0` (`baseline_greedy_dfs`) -> `8` (`8` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_ricochet_robots","level_id":"rr_06_upstream_default_8","rng_seed":0,"actions":[...]}
```
- **Actions**: Robot slide tokens (`<color><dir>`) per step.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
