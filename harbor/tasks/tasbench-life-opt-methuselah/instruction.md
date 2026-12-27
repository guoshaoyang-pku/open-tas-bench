# Game of Life Methuselah Population Optimization

Place up to 8 live cells inside the 6x6 seed box to maximize cumulative population over 50 ticks.

## Spec
- **Task / Game**: `tasbench-life-opt-methuselah` | `life_opt` / `box6x6-k8-t50` (seed `19`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/life_opt.py` (`LifeOptEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Cumulative Live-Cell Ticks` (higher is better); continuous score
- **Baseline / Target**: `10.0` (`random_seed_baseline`) -> `1904.0` (`58` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"life_opt","level_id":"box6x6-k8-t50","rng_seed":19,"actions":[...]}
```
- **Actions**: List of `["place", r, c]` (in 6x6 center box) followed by `["tick"]` commands.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
