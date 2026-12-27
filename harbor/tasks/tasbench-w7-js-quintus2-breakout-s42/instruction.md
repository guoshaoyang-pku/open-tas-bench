# Quintus2 Breakout (seed 42)

Maximize brick-clearing score across levels 1-3 in Quintus2 Breakout (seed 42).

## Spec
- **Task / Game**: `tasbench-w7-js-quintus2-breakout-s42` | `ext_js_quintus2_breakout` / `levels_1_3_s42` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_quintus2/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score (3 levels)` (higher is better); continuous score
- **Baseline / Target**: `470.0` (`baseline_track`) -> `1170` (`14400` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_quintus2_breakout","level_id":"levels_1_3_s42","rng_seed":42,"actions":[...]}
```
- **Actions**: Per-tick integer paddle bitmasks (`0..63`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
