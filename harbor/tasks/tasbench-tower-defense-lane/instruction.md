# Tower Defense Micro 8x5 4-Wave Economy

Defend all 4 enemy waves on lane-8x5-w4 with zero leaks and high remaining economy score.

## Spec
- **Task / Game**: `tasbench-tower-defense-lane` | `tower_defense_micro` / `lane-8x5-w4` (seed `0`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/tower_defense_micro.py` (`TowerDefenseMicroEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `td_efficiency_score` (higher is better); continuous score
- **Baseline / Target**: `-1808.0` (`single_archer_baseline`) -> `8014.0` (`66` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"tower_defense_micro","level_id":"lane-8x5-w4","rng_seed":0,"actions":[...]}
```
- **Actions**: List of `"BUILD:<kind>:<x>:<y>"`, `"UPGRADE:<x>:<y>"`, `"SELL:<x>:<y>"`, or `"NOOP"` commands.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
