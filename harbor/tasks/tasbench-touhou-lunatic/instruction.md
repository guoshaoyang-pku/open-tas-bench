# Touhou Micro Stage-1 Lunatic Graze TAS

Survive deterministic Lunatic bullet patterns while maximizing graze + survival score.

## Spec
- **Task / Game**: `tasbench-touhou-lunatic` | `touhou_micro` / `stage1-lunatic` (seed `0`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/touhou_micro.py` (`TouhouMicroEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `graze_survival_score` (higher is better); continuous score
- **Baseline / Target**: `1560.0` (`blind_weave_baseline`) -> `10760.0` (`556` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"touhou_micro","level_id":"stage1-lunatic","rng_seed":0,"actions":[...]}
```
- **Actions**: List of directional tokens (`STAY|U|D|L|R|UL|UR|DL|DR`), optionally prefixed with `F_` for focus mode.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
