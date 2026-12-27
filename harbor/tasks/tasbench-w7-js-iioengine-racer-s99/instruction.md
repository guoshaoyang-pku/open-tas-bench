# iioEngine 3-Lap Racer (seed 99)

Complete 3 laps through traffic on iioEngine Racer (seed 99) maximizing finish score.

## Spec
- **Task / Game**: `tasbench-w7-js-iioengine-racer-s99` | `ext_js_iioengine_racer` / `racer_3laps_traffic` (seed `99`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_iioengine/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Time-remaining score (higher is better; 3 laps with 6 traffic cars; upstream has no gameplay RNG)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`baseline_noop`) -> `29900` (`6010` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_iioengine_racer","level_id":"racer_3laps_traffic","rng_seed":99,"actions":[...]}
```
- **Actions**: Per-tick integer steering/throttle bitmasks (`0..63`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
