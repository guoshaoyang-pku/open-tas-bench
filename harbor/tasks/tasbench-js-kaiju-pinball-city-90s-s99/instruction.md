# JS Kaiju Pinball 90s: city-90s (seed 99)

Maximize 90-second deterministic Kaiju Pinball score. Level: `city-90s` (seed 99).

## Spec
- **Task / Game**: `tasbench-js-kaiju-pinball-city-90s-s99` | `ext_js_kaiju_pinball` / `city-90s` (seed `99`, `120 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_kaiju_pinball/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); continuous score
- **Baseline / Target**: `32746` (`baseline_reactive_flippers_v1`) -> `232712` (`10800` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_kaiju_pinball","level_id":"city-90s","rng_seed":99,"actions":[...]}
```
- **Actions**: List of per-tick integer input bitmasks (`0..15`) at 120 Hz.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
