# JS Pinertia Physics Pinball: tiny_table_s1337

Optimize flipper timing on the Pinertia physics table. Level: `tiny_table_s1337` (seed 1337).

## Spec
- **Task / Game**: `tasbench-js-pinertia-tiny-table-s1337` | `ext_js_pinertia` / `tiny_table_s1337` (seed `1337`, `240 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_pinertia/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); continuous score
- **Baseline / Target**: `1200` (`baseline_no_flip`) -> `13900` (`10800` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_pinertia","level_id":"tiny_table_s1337","rng_seed":1337,"actions":[...]}
```
- **Actions**: List of timed actuator dicts `{"step": int, "id": str, "on": bool}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
