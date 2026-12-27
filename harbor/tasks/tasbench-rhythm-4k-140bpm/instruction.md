# Rhythm 4K 140 BPM Full-Combo Timing

Maximize judgement accuracy and combo score across the 140 BPM 4-key chart.

## Spec
- **Task / Game**: `tasbench-rhythm-4k-140bpm` | `rhythm_4k` / `chart-4k-140bpm` (seed `0`, `120.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/rhythm_4k.py` (`Rhythm4KEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `rhythm_score` (higher is better); continuous score
- **Baseline / Target**: `20245.0` (`late_tap_baseline`) -> `39525.0` (`633` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"rhythm_4k","level_id":"chart-4k-140bpm","rng_seed":0,"actions":[...]}
```
- **Actions**: List of 4-lane bitmask integers (`0..15`) one per tick.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
