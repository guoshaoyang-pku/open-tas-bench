# Three.js Tower Defense: meadow_8waves (seed 42)

Maximize `score` on Three.js Tower Defense level `meadow_8waves` (seed 42) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-scenoco-three-td-meadow-8waves-s42` | `ext_js_scenoco_three_td` / `meadow_8waves` (seed `42`, `30 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_scenoco_three_td/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); continuous score
- **Baseline / Target**: `8574.0` (`baseline_archer_pads`) -> `10284` (`6541` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_scenoco_three_td","level_id":"meadow_8waves","rng_seed":42,"actions":[...]}
```
- **Actions**: Tower placement and upgrade action commands.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
