# GTA7 City Pursuit: city_pursuit_1800t_60hz (seed 99)

Maximize `Score (checkpoints + distance + drift + evasion - crashes)` on GTA7 City Pursuit level `city_pursuit_1800t_60hz` (seed 99) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-gta7-pursuit-s99` | `ext_js_gta7` / `city_pursuit_1800t_60hz` (seed `99`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_gta7/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score (checkpoints + distance + drift + evasion - crashes)` (higher is better); continuous score
- **Baseline / Target**: `-1188.3621` (`baseline_reactive_v1`) -> `4486.5369` (`1800` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_gta7","level_id":"city_pursuit_1800t_60hz","rng_seed":99,"actions":[...]}
```
- **Actions**: Per-tick driving control tokens (`W`/`C`/`S` throttle + `L`/`N`/`R` steer + optional `H` handbrake) for 1800 ticks.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
