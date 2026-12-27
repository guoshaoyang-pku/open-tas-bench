# Luna Adventures: seed42_procedural_40chunks (seed 42)

Maximize `score` on Luna Adventures level `seed42_procedural_40chunks` (seed 42) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-luna-adventures-seed42-procedural-40chunks` | `ext_js_luna_adventures` / `seed42_procedural_40chunks` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_luna_adventures/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); continuous score
- **Baseline / Target**: `0.0` (`zero_score_baseline`) -> `4000` (`2805` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_luna_adventures","level_id":"seed42_procedural_40chunks","rng_seed":42,"actions":[...]}
```
- **Actions**: Per-tick platformer action tokens (`N`, `J`, `L`, `R`, etc.).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
