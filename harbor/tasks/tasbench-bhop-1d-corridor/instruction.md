# Bhop 1D Air-Strafe Corridor Speedrun

Traverse the 120-unit bunnyhop corridor using air-strafing in minimal ticks (lower is better).

## Spec
- **Task / Game**: `tasbench-bhop-1d-corridor` | `bhop_1d` / `corridor-120u` (seed `0`, `100.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/bhop_1d.py` (`Bhop1DEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `ticks_to_finish` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1000.0` (`plain_run_baseline`) -> `732.0` (`732` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"bhop_1d","level_id":"corridor-120u","rng_seed":0,"actions":[...]}
```
- **Actions**: List of `[jump, strafe, yaw_delta]` integer triples (`jump in 0..1`, `strafe in -1..1`, `yaw_delta in -1..1`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
