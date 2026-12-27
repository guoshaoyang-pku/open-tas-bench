# water_jug (jug-3-12-8-5-6)

Optimize water_jug level `jug-3-12-8-5-6` (seed 0) to match or beat the verified reference solution.

## Spec
- **Task / Game**: `tasbench-w7-env-water-jug-jug-3-12-8-5-6` | `water_jug` / `jug-3-12-8-5-6` (seed `0`, `1.0 Hz`)
- **Kernel**: `harness.envs.water_jug` (`WaterJugEnv`) via `harbor/runtime/evaluator.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `pours` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1060.0` (`random_baseline`) -> `6.0` (`6` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"water_jug","level_id":"jug-3-12-8-5-6","rng_seed":0,"actions":[...]}
```
- **Actions**: List of `["pour", src, dst]`, `["fill", idx]`, or `["empty", idx]` commands (`0<=idx<3`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
