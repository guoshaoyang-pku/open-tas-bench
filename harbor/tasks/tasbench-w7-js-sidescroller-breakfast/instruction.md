# Canvas Sidescroller (breakfast_table)

Speedrun the breakfast_table platformer stage with zero deaths in minimum ticks.

## Spec
- **Task / Game**: `tasbench-w7-js-sidescroller-breakfast` | `ext_js_canvas_sidescroller` / `breakfast_table` (seed `0`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_canvas_sidescroller/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `ticks` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1200.0` (`baseline_timeout`) -> `457` (`457` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_canvas_sidescroller","level_id":"breakfast_table","rng_seed":0,"actions":[...]}
```
- **Actions**: Per-tick input strings composed of `L`, `R`, `J`, `N`, `.` (e.g. `"R"`, `"RJ"`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
