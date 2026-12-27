# I Wanna Micro 120 Hz Spike Corridor TAS

Clear stage-1-spike-corridor at 120 Hz in the fewest frames without dying (lower is better).

## Spec
- **Task / Game**: `tasbench-iwanna-spike-corridor` | `iwanna-micro-120hz` / `stage-1-spike-corridor` (seed `0`, `120.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/iwanna_micro.py` (`IwannaMicroEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `ticks to clear` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `12576.0` (`naive_baseline`) -> `631.0` (`631` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"iwanna-micro-120hz","level_id":"stage-1-spike-corridor","rng_seed":0,"actions":[...]}
```
- **Actions**: List of 4-bit integer bitmasks (`0..15`: bit0=Left, bit1=Right, bit2=JumpHold, bit3=JumpPress) at 120 Hz.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
