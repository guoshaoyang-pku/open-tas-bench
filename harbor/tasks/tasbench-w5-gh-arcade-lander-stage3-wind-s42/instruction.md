# GH Arcade: Lander: stage3_wind (seed 42)

Maximize `Score (higher is better; stage 3 wind, fuel+soft bonuses)` on GH Arcade: Lander level `stage3_wind` (seed 42) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-gh-arcade-lander-stage3-wind-s42` | `ext_js_gh_arcade_lander` / `stage3_wind` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_gh_arcade_lander/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score (higher is better; stage 3 wind, fuel+soft bonuses)` (higher is better); continuous score
- **Baseline / Target**: `0.0` (`baseline_pid`) -> `433` (`454` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_gh_arcade_lander","level_id":"stage3_wind","rng_seed":42,"actions":[...]}
```
- **Actions**: Per-frame lunar lander thrust/attitude tokens.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
