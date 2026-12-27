# Unicorn Drift 2-Lap Oval (seed 42)

Complete 2 laps on Unicorn Drift rainbow_oval_2lap_0crash in minimum race time.

## Spec
- **Task / Game**: `tasbench-w7-js-unicorn-drift-oval` | `ext_js_unicorn_drift` / `rainbow_oval_2lap_0crash` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_unicorn_drift/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `race_time_sec (lower is better)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `66.25` (`baseline_p_follow`) -> `43.2` (`2774` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_unicorn_drift","level_id":"rainbow_oval_2lap_0crash","rng_seed":42,"actions":[...]}
```
- **Actions**: Per-tick steering/drift strings (e.g. `"N"`, `"W"`, `"WLD"`, `"WRD"`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
