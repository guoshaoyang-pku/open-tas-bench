# Brickstorm: level1_seed1 (seed 1)

Maximize `brickstorm_score (higher_is_better)` on Brickstorm level `level1_seed1_tas` (seed 1) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-brickstorm-level1-seed1` | `ext_js_brickstorm` / `level1_seed1_tas` (seed `1`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_brickstorm/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `brickstorm_score (higher_is_better)` (higher is better); continuous score
- **Baseline / Target**: `3834.0` (`baseline_center_tracker`) -> `4803` (`2384` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_brickstorm","level_id":"level1_seed1_tas","rng_seed":1,"actions":[...]}
```
- **Actions**: Timed input events `{"tick":N,"action":"press"|"release","control":"left"|"right"|"launch"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
