# JS Pinertia Physics Pinball: aim_target_s42

Optimize flipper timing on the Pinertia physics table. Level: `aim_target_s42` (seed 42).

## Spec
- **Task / Game**: `tasbench-js-pinertia-aim-target-s42` | `ext_js_pinertia` / `aim_target_s42` (seed `42`, `240 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_pinertia/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `steps_to_target` (lower is better); continuous score
- **Baseline / Target**: `720` (`baseline_no_flip`) -> `272` (`272` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_pinertia","level_id":"aim_target_s42","rng_seed":42,"actions":[...]}
```
- **Actions**: List of timed actuator dicts `{"step": int, "id": str, "on": bool}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
