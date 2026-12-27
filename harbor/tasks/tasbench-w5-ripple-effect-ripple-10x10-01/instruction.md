# Ripple Effect: ripple_10x10_01 (seed 5907)

Maximize `Cells Solved` on Ripple Effect level `ripple_10x10_01` (seed 5907) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-ripple-effect-ripple-10x10-01` | `ext_ts_ripple_effect` / `ripple_10x10_01` (seed `5907`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_ripple_effect/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Cells Solved` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `22.0` (`baseline_region_only_v1`) -> `100` (`86` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_ripple_effect","level_id":"ripple_10x10_01","rng_seed":5907,"actions":[...]}
```
- **Actions**: Cell value assignment actions `[row, col, val]` per step.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
