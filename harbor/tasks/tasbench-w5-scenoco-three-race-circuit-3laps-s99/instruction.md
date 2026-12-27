# Three.js Circuit Race: circuit_3laps (seed 99)

Minimize `frames_to_finish` on Three.js Circuit Race level `circuit_3laps` (seed 99) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-scenoco-three-race-circuit-3laps-s99` | `ext_js_scenoco_three_race` / `circuit_3laps` (seed `99`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_scenoco_three_race/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `frames_to_finish` (lower is better); continuous score
- **Baseline / Target**: `3276.0` (`baseline_cardriver`) -> `2032` (`2032` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_scenoco_three_race","level_id":"circuit_3laps","rng_seed":99,"actions":[...]}
```
- **Actions**: Per-frame steering/throttle control tokens.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
