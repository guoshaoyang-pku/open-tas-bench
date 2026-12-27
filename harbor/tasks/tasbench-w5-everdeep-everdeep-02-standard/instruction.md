# Everdeep Tactics: everdeep_02_standard (seed 202)

Maximize `Run score (10000 - turns if cleared; else floor * 100)` on Everdeep Tactics level `everdeep_02_standard` (seed 202) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-everdeep-everdeep-02-standard` | `ext_js_everdeep` / `everdeep_02_standard` (seed `202`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_everdeep/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Run score (10000 - turns if cleared; else floor * 100)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `9538.0` (`baseline_balanced`) -> `9577` (`423` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_everdeep","level_id":"everdeep_02_standard","rng_seed":202,"actions":[...]}
```
- **Actions**: Turn-based tactical command actions matching Everdeep engine.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
