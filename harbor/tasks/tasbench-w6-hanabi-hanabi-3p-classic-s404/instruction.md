# Hanabi (TS): hanabi_3p_classic_s404 (seed 404)

Maximize `hanabi_fireworks_score` on Hanabi (TS) level `hanabi_3p_classic_s404` (seed 404) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-hanabi-hanabi-3p-classic-s404` | `ext_ts_hanabi` / `hanabi_3p_classic_s404` (seed `404`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_hanabi/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `hanabi_fireworks_score` (higher is better); continuous score
- **Baseline / Target**: `14.0` (`baseline_naive_v1`) -> `17` (`62` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_hanabi","level_id":"hanabi_3p_classic_s404","rng_seed":404,"actions":[...]}
```
- **Actions**: Turn action strings `"P<id>:PLAY:<idx>"`, `"P<id>:DISC:<idx>"`, `"P<id>:HINT:P<to>:C:<col>"`, or `"P<id>:HINT:P<to>:N:<num>"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
