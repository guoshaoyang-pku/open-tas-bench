# ext_js_everdeep (everdeep_06_sprint)

Solve/optimize ext_js_everdeep level `everdeep_06_sprint` (seed 606) to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-js5-everdeep-everdeep-06-sprint` | `ext_js_everdeep` / `everdeep_06_sprint` (seed `606`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_everdeep/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Run score (10000 - turns if cleared; else floor * 100)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `9554.0` (`baseline_balanced`) -> `9562` (`438` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_everdeep","level_id":"everdeep_06_sprint","rng_seed":606,"actions":[...]}
```
- **Actions**: Turn-based tactical command actions matching Everdeep engine.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
