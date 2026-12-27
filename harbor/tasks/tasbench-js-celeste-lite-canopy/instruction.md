# JS Celeste-Lite Canopy Room 60 Hz Speedrun

Clear the `canopy` room on `ext_js_celeste_lite` in minimal 60 Hz frames (lower is better).

## Spec
- **Task / Game**: `tasbench-js-celeste-lite-canopy` | `ext_js_celeste_lite` / `canopy` (seed `0`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_celeste_lite/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `ticks` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `90` (`beam_bfs_tas_v1`) -> `68` (`68` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_celeste_lite","level_id":"canopy","rng_seed":0,"actions":[...]}
```
- **Actions**: List of frame input strings composed of `L,R,U,D,J,X,C,G` (or `""`) at 60 Hz.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
