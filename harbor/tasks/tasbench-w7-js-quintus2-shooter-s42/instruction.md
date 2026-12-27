# Quintus2 Space Shooter (seed 42)

Maximize 60-second enemy wave score in Quintus2 Space Shooter (seed 42).

## Spec
- **Task / Game**: `tasbench-w7-js-quintus2-shooter-s42` | `ext_js_quintus2_space_shooter` / `waves_60s_s42` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_quintus2/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score (60s waves)` (higher is better); continuous score
- **Baseline / Target**: `260.0` (`baseline_sweep`) -> `800` (`3600` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_quintus2_space_shooter","level_id":"waves_60s_s42","rng_seed":42,"actions":[...]}
```
- **Actions**: Per-tick integer input bitmasks (`0..63`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
