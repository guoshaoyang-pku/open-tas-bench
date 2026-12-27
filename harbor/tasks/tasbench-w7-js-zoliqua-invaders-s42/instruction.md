# ZoliQua Invaders 3-Wave (seed 42)

Clear 3 waves with zero deaths on ZoliQua Invaders (seed 42).

## Spec
- **Task / Game**: `tasbench-w7-js-zoliqua-invaders-s42` | `ext_js_zoliqua_invaders` / `arcade_3waves_0death_fast` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_zoliqua_invaders/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score (higher is better; target 3 waves cleared, 0 deaths)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`baseline_noop`) -> `3120` (`6457` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_zoliqua_invaders","level_id":"arcade_3waves_0death_fast","rng_seed":42,"actions":[...]}
```
- **Actions**: Per-tick input strings composed of `.`, `L`, `R`, `F`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
