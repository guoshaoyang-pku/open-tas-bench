# iwanna-micro-120hz (stage-3-jump-cancel-tower)

Optimize iwanna-micro-120hz level `stage-3-jump-cancel-tower` (seed 0) to match or beat the verified reference solution.

## Spec
- **Task / Game**: `tasbench-w7-env-iwanna-micro-120hz-stage-3-jump-cancel-tower` | `iwanna-micro-120hz` / `stage-3-jump-cancel-tower` (seed `0`, `120.0 Hz`)
- **Kernel**: `harness.envs.iwanna_micro` (`IwannaMicroEnv`) via `harbor/runtime/evaluator.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `ticks to clear` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `12954.0` (`naive_baseline`) -> `578.0` (`578` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"iwanna-micro-120hz","level_id":"stage-3-jump-cancel-tower","rng_seed":0,"actions":[...]}
```
- **Actions**: List of 4-bit integer bitmasks (`0..15`: bit0=Left, bit1=Right, bit2=JumpHold, bit3=JumpPress) at 120 Hz.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
