# iioEngine Scroll Shooter (seed 99)

Maximize 60-second intercept score on iioEngine Scroll Shooter (seed 99).

## Spec
- **Task / Game**: `tasbench-w7-js-iioengine-scrollshooter-s99` | `ext_js_iioengine_scrollshooter` / `scrollshooter_60s_score` (seed `99`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_iioengine/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score in 60s (higher is better; big meteor=50 + splits into 5 small, small=10)` (higher is better); continuous score
- **Baseline / Target**: `1200.0` (`builtin_autopilot`) -> `3160` (`3600` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_iioengine_scrollshooter","level_id":"scrollshooter_60s_score","rng_seed":99,"actions":[...]}
```
- **Actions**: Per-tick integer input bitmasks (`0..63`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
