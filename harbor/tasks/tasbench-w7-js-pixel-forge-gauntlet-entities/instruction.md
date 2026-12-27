# Pixel Forge (gauntlet_entities)

Speedrun Pixel Forge stage gauntlet_entities to clear in minimum ticks.

## Spec
- **Task / Game**: `tasbench-w7-js-pixel-forge-gauntlet-entities` | `ext_js_pixel_forge` / `gauntlet_entities` (seed `1`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_pixel_forge/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `ticks_to_clear` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1800.0` (`baseline_run_jump`) -> `586` (`586` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_pixel_forge","level_id":"gauntlet_entities","rng_seed":1,"actions":[...]}
```
- **Actions**: Per-tick button strings composed of `L`, `R`, `U`, `D`, `A`, `B`, `.`, `N`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
