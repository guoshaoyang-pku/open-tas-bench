# DDNet Hook Micro Gap-Course Speedrun

Swing across the spike pits with the grapple hook and reach the finish gate in minimal ticks (lower is better).

## Spec
- **Task / Game**: `tasbench-ddnet-hook-course` | `ddnet_hook_micro` / `hook-gap-course` (seed `0`, `50.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/ddnet_hook_micro.py` (`DdnetHookMicroEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `ticks_to_finish` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `450.0` (`walk_jump_baseline`) -> `113.0` (`113` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ddnet_hook_micro","level_id":"hook-gap-course","rng_seed":0,"actions":[...]}
```
- **Actions**: List of `[move_x, jump, hook]` integer triples (`move_x in -1..1`, `jump in 0..1`, `hook in 0..2`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
