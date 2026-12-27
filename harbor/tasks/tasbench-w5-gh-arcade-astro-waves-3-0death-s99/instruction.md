# GH Arcade: Astro: waves_3_0death (seed 99)

Maximize `Score (higher is better; target 3 waves cleared, 0 deaths)` on GH Arcade: Astro level `waves_3_0death` (seed 99) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-gh-arcade-astro-waves-3-0death-s99` | `ext_js_gh_arcade_astro` / `waves_3_0death` (seed `99`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_gh_arcade_astro/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score (higher is better; target 3 waves cleared, 0 deaths)` (higher is better); continuous score
- **Baseline / Target**: `7700.0` (`baseline_spin_fire`) -> `8300` (`2633` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_gh_arcade_astro","level_id":"waves_3_0death","rng_seed":99,"actions":[...]}
```
- **Actions**: Per-frame arcade control tokens (thrust/rotate/fire).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
