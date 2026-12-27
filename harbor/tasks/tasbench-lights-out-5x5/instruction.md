# Lights Out 5x5 GF(2) Minimum Presses

Extinguish all lights on the 5x5 Lights Out board in the minimum number of presses (lower is better).

## Spec
- **Task / Game**: `tasbench-lights-out-5x5` | `lights_out` / `standard-5x5` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/lights_out.py` (`EnvLightsOut`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Presses (lower is better)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `11.0` (`naive_chase_lights`) -> `10.0` (`10` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"lights_out","level_id":"standard-5x5","rng_seed":42,"actions":[...]}
```
- **Actions**: List of flattened toggle cell indices `r * 5 + c` in `0..24`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
