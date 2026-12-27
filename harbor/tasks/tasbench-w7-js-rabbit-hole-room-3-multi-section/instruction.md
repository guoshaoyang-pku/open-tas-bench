# Rabbit Hole (room_3_multi_section)

Clear Rabbit Hole room_3_multi_section with zero deaths, maximum sources, and minimum ticks.

## Spec
- **Task / Game**: `tasbench-w7-js-rabbit-hole-room-3-multi-section` | `ext_js_rabbit_hole` / `room_3_multi_section` (seed `42`, `120 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_rabbit_hole/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score (100000*won + 500*sources - 50000*deaths - ticks)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-453600.0` (`baseline_naive_descent`) -> `99514` (`486` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_rabbit_hole","level_id":"room_3_multi_section","rng_seed":42,"actions":[...]}
```
- **Actions**: Per-tick input strings composed of `L`, `R`, `U`, `D`, `J`, `N`, `.`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
