# Neon Roads (w10r3)

Complete Neon Roads track w10r3 in minimum ticks without dying.

## Spec
- **Task / Game**: `tasbench-w7-js-neon-roads-w10r3` | `ext_js_neon_roads` / `w10r3` (seed `0`, `120 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_neon_roads/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `ticks` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1993.0` (`baseline_upstream_beam`) -> `1992` (`1992` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_neon_roads","level_id":"w10r3","rng_seed":0,"actions":[...]}
```
- **Actions**: Per-tick quantized control strings `"<steer>:<throttle>:<jump>"` (e.g. `"-31:31:0"`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
