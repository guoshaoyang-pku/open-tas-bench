# Quintus2 Artillery (seed 99)

Maximize ballistic target destruction score in Quintus2 Artillery (seed 99).

## Spec
- **Task / Game**: `tasbench-w7-js-quintus2-artillery-s99` | `ext_js_quintus2_artillery` / `round_s99` (seed `99`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_quintus2/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score (direct hits + ammo bonus)` (higher is better); continuous score
- **Baseline / Target**: `700.0` (`baseline_simple`) -> `1250` (`635` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_quintus2_artillery","level_id":"round_s99","rng_seed":99,"actions":[...]}
```
- **Actions**: Per-tick integer input bitmasks (`0..63`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
