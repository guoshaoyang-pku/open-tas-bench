# JS JEV 3D Flight Combat: intercept_seed42

Intercept and eliminate all hostile targets in minimal ticks (lower is better). Level: `intercept_seed42` (seed 42).

## Spec
- **Task / Game**: `tasbench-js-jev-flight-combat-intercept-seed42` | `ext_js_jev_flight_combat` / `intercept_seed42` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_jev_flight_combat/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `finish_ticks` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `825` (`baseline_local_ai`) -> `497` (`497` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_jev_flight_combat","level_id":"intercept_seed42","rng_seed":42,"actions":[...]}
```
- **Actions**: List of 7-element control vectors `[pitch_or_turn, throttle, ..., fire, afterburner]`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
