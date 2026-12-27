# RaceForge (ironvale)

Complete all laps on RaceForge ironvale with zero crashes in minimum race time.

## Spec
- **Task / Game**: `tasbench-w7-js-raceforge-ironvale` | `ext_js_raceforge` / `ironvale_4lap_0crash` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_raceforge/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `race_time_sec` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `80.966667` (`baseline_ai_vector`) -> `62.583333` (`3755` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_raceforge","level_id":"ironvale_4lap_0crash","rng_seed":42,"actions":[...]}
```
- **Actions**: Per-tick control strings composed of `W`, `S`, `A`, `D`, `L`, `R`, `B`, `N`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
