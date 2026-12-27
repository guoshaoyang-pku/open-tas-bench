# Brickstorm: level2_seed42 (seed 42)

Maximize `brickstorm_score (higher_is_better)` on Brickstorm level `level2_seed42_tas` (seed 42) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-brickstorm-level2-seed42` | `ext_js_brickstorm` / `level2_seed42_tas` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_brickstorm/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `brickstorm_score (higher_is_better)` (higher is better); continuous score
- **Baseline / Target**: `5458.0` (`baseline_center_tracker`) -> `6921` (`2169` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_brickstorm","level_id":"level2_seed42_tas","rng_seed":42,"actions":[...]}
```
- **Actions**: Timed input events `{"tick":N,"action":"press"|"release","control":"left"|"right"|"launch"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
