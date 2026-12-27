# Vibez Surf neon_cruise_120bpm (seed 99)

Collect beat blocks along neon_cruise_120bpm (seed 99) maximizing rhythm surf score.

## Spec
- **Task / Game**: `tasbench-w7-js-vibez-surf-neon-cruise-120bpm-s99` | `ext_js_vibez_surf` / `neon_cruise_120bpm` (seed `99`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_vibez_surf/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `points` (higher is better); continuous score
- **Baseline / Target**: `1.0` (`baseline_noop`) -> `6750` (`1800` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_vibez_surf","level_id":"neon_cruise_120bpm","rng_seed":99,"actions":[...]}
```
- **Actions**: Per-tick steering strings `"L"`, `"N"`, or `"R"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
