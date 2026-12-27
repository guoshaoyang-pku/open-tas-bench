# ext_js_lightsoff_solver (p02_3x3_corners)

Solve/optimize ext_js_lightsoff_solver level `p02_3x3_corners` (seed 20261226) to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-js5-lightsoff-solver-p02-3x3-corners` | `ext_js_lightsoff_solver` / `p02_3x3_corners` (seed `20261226`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_lightsoff_solver/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Lights turned off` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `7.0` (`baseline_chase_lights`) -> `9` (`4` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_lightsoff_solver","level_id":"p02_3x3_corners","rng_seed":20261226,"actions":[...]}
```
- **Actions**: Toggle cell actions `[row, col]` or cell indices per step.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
