# Pocket Peak Summit Speedrun

Climb Pocket Peak to the summit with zero falls in minimum ticks.

## Spec
- **Task / Game**: `tasbench-w7-js-pocket-peak-summit` | `ext_js_pocket_peak` / `pocket_peak_summit_0fall_fast` (seed `20261227`, `120 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_pocket_peak/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `ticks_to_summit_win` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1124.0` (`baseline_walk_classic`) -> `599` (`599` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_pocket_peak","level_id":"pocket_peak_summit_0fall_fast","rng_seed":20261227,"actions":[...]}
```
- **Actions**: Per-tick strings `"N"` or `"M:<yaw_deg>:<jump>:<sprint>"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
