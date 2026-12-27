# JS GravitySwitch 120 Hz Level-08 Speedrun

Clear `level_08_over_the_pillar` in minimal simulated time (ms, lower is better) on the Node.js GravitySwitch engine.

## Spec
- **Task / Game**: `tasbench-js-gravity-switch` | `ext_js_gravity_switch` / `level_08_over_the_pillar` (seed `42`, `120 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_gravity_switch/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Total simulation time in ms at 120 Hz fixed timestep (lower is better; move_count par tiebreak)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `8708.333` (`baseline_authored_solution`) -> `1758.333` (`211` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_gravity_switch","level_id":"level_08_over_the_pillar","rng_seed":42,"actions":[...]}
```
- **Actions**: List of scheduled gravity flips formatted as `"tick=<int> dir=<up|down|left|right>"` at 120 Hz.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
