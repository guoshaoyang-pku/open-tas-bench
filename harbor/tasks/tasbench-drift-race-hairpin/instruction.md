# Drift Race 2D Hairpin 1-Lap Time Trial

Complete 1 lap of the hairpin circuit using apex drifting in the fewest ticks (lower is better).

## Spec
- **Task / Game**: `tasbench-drift-race-hairpin` | `drift_race_2d` / `hairpin-1lap` (seed `0`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/drift_race_2d.py` (`DriftRace2DEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `frames_to_finish` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `900.0` (`cruise_no_drift_baseline`) -> `290.0` (`290` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"drift_race_2d","level_id":"hairpin-1lap","rng_seed":0,"actions":[...]}
```
- **Actions**: List of `[throttle, steer, drift]` integer triples (`throttle in 0..1`, `steer in -1..1`, `drift in 0..1`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
