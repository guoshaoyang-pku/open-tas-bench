# JS Voxel Dungeon 120s Endless: endless_120s (seed 99)

Maximize composite dungeon score (`floor*1000 + kills*100 + gold`) over 120 seconds. Level: `endless_120s` (seed 99).

## Spec
- **Task / Game**: `tasbench-js-voxel-dungeon-endless-120s-s99` | `ext_js_voxel_dungeon` / `endless_120s` (seed `99`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_voxel_dungeon/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `composite_score (floor*1000 + kills*100 + gold)` (higher is better); continuous score
- **Baseline / Target**: `1000` (`baseline_greedy_forward`) -> `9100` (`7200` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_voxel_dungeon","level_id":"endless_120s","rng_seed":99,"actions":[...]}
```
- **Actions**: List of 60 Hz frame input strings composed of `[.UDLRWASDFX]`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
