# GH Arcade: Glide: run_1500m_all_hazards (seed 42)

Maximize `Score (higher is better; 1500m target + orb streak bonus up to x8)` on GH Arcade: Glide level `run_1500m_all_hazards` (seed 42) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-gh-arcade-glide-run-1500m-all-hazards-s42` | `ext_js_gh_arcade_glide` / `run_1500m_all_hazards` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_gh_arcade_glide/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score (higher is better; 1500m target + orb streak bonus up to x8)` (higher is better); continuous score
- **Baseline / Target**: `2653.0` (`baseline_center_track`) -> `10360` (`2659` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_gh_arcade_glide","level_id":"run_1500m_all_hazards","rng_seed":42,"actions":[...]}
```
- **Actions**: Per-frame glide steering/boost tokens (`L`, `R`, `T`, `N`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
