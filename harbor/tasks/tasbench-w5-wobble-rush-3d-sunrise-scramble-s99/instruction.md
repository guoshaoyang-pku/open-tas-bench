# Wobble Rush 3D: sunrise-scramble (seed 99)

Minimize `clear_ticks` on Wobble Rush 3D level `sunrise-scramble` (seed 99) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-wobble-rush-3d-sunrise-scramble-s99` | `ext_js_wobble_rush_3d` / `sunrise-scramble` (seed `99`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_wobble_rush_3d/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `clear_ticks` (lower is better); continuous score
- **Baseline / Target**: `1748.0` (`baseline_upstream_npc`) -> `252` (`252` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_wobble_rush_3d","level_id":"sunrise-scramble","rng_seed":99,"actions":[...]}
```
- **Actions**: Per-tick 3D obstacle-course steering/jump tokens.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
