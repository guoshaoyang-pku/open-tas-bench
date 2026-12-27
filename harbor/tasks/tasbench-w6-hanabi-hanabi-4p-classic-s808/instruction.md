# Hanabi (TS): hanabi_4p_classic_s808 (seed 808)

Maximize `hanabi_fireworks_score` on Hanabi (TS) level `hanabi_4p_classic_s808` (seed 808) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-hanabi-hanabi-4p-classic-s808` | `ext_ts_hanabi` / `hanabi_4p_classic_s808` (seed `808`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_hanabi/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `hanabi_fireworks_score` (higher is better); continuous score
- **Baseline / Target**: `13.0` (`baseline_naive_v1`) -> `20` (`61` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_hanabi","level_id":"hanabi_4p_classic_s808","rng_seed":808,"actions":[...]}
```
- **Actions**: Turn action strings `"P<id>:PLAY:<idx>"`, `"P<id>:DISC:<idx>"`, `"P<id>:HINT:P<to>:C:<col>"`, or `"P<id>:HINT:P<to>:N:<num>"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
