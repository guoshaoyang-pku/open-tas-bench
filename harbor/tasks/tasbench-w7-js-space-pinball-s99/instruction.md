# Space Pinball 90s (seed 99)

Maximize 90-second 120 Hz pinball score on Space Pinball (seed 99).

## Spec
- **Task / Game**: `tasbench-w7-js-space-pinball-s99` | `ext_js_space_pinball` / `arcade_120hz_90s` (seed `99`, `120 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_space_pinball/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score (higher is better; 3-ball game, 90s cap at 120Hz)` (higher is better); continuous score
- **Baseline / Target**: `14300.0` (`baseline_plunger_reactive`) -> `92900` (`10800` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_space_pinball","level_id":"arcade_120hz_90s","rng_seed":99,"actions":[...]}
```
- **Actions**: Per-tick flipper/plunger strings composed of `.`, `L`, `R`, `P`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
