# Ludus Lights_Out (lights_out_5x5_medium)

Solve Ludus lights_out_5x5_medium in minimum moves using unmodified upstream Ludus engine.

## Spec
- **Task / Game**: `tasbench-w7-js-ludus-lights-out-5x5-medium` | `ext_js_ludus` / `lights_out_5x5_medium` (seed `1337`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_ludus/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `moves` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `25.0` (`baseline_unsolved_cap`) -> `6` (`6` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_ludus","level_id":"lights_out_5x5_medium","rng_seed":1337,"actions":[...]}
```
- **Actions**: Cell toggle strings `"r<row>c<col>"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
