# Pong Micro First-to-7 Spin Rally

Win the deterministic first-to-7 Pong match with maximum point differential (seed 42).

## Spec
- **Task / Game**: `tasbench-pong-micro-first7` | `pong_micro` / `first-to-7` (seed `42`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/pong_micro.py` (`PongMicroEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score_diff` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-1.0` (`follow_baseline`) -> `7.0` (`4570` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"pong_micro","level_id":"first-to-7","rng_seed":42,"actions":[...]}
```
- **Actions**: List of paddle commands in `{"up","down","noop"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
