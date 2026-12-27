# Dead Signal Zombies Extraction (seed 42)

Complete exclusion_zone_extraction (seed 42) with high headshot/kill extraction score.

## Spec
- **Task / Game**: `tasbench-w7-js-dead-signal-zombies-s42` | `ext_js_dead_signal_zombies` / `exclusion_zone_extraction` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_dead_signal_zombies/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1400.0` (`baseline_patrol_shoot`) -> `67249` (`17863` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_dead_signal_zombies","level_id":"exclusion_zone_extraction","rng_seed":42,"actions":[...]}
```
- **Actions**: Per-tick 3-int arrays `[bitmask, aim_dx, aim_dy]` at 60 Hz.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
