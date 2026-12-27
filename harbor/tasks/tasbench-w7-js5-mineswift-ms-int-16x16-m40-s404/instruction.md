# ext_js_mineswift (ms_int_16x16_m40_s404)

Solve/optimize ext_js_mineswift level `ms_int_16x16_m40_s404` to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-js5-mineswift-ms-int-16x16-m40-s404` | `ext_js_mineswift` / `ms_int_16x16_m40_s404` (seed `404`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_mineswift/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Penalty-adjusted clicks (open_actions + 10000 if unsolved, lower is better)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `85.0` (`baseline_local_1step_v1`) -> `87` (`127` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_mineswift","level_id":"ms_int_16x16_m40_s404","rng_seed":404,"actions":[...]}
```
- **Actions**: Cell open/flag action tokens per step.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
