# JSRL Roguelike: jsrl_map_test_s101 (seed 101)

Minimize `Turns Taken` on JSRL Roguelike level `jsrl_map_test_s101` (seed 101) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-jsrl-jsrl-map-test-s101` | `ext_ts_jsrl` / `jsrl_map_test_s101` (seed `101`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_jsrl/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Turns Taken` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `60.0` (`synthetic_max_turns_unsolved`) -> `16` (`16` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_jsrl","level_id":"jsrl_map_test_s101","rng_seed":101,"actions":[...]}
```
- **Actions**: Turn action strings from `{N,S,E,W,NE,NW,SE,SW,PICKUP,WAIT}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
