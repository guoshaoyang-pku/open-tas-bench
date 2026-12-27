# Flappy Multi-Seed 5-Seed Pipe Suite

Maximize cumulative pipes cleared across all 5 deterministic Flappy seeds.

## Spec
- **Task / Game**: `tasbench-flappy-multi-seed` | `flappy_multi_seed` / `suite-5seeds` (seed `0`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/flappy_multi_seed.py` (`FlappyMultiSeedEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `mean_pipes_cleared` (higher is better); continuous score
- **Baseline / Target**: `0.0` (`periodic_flap_baseline`) -> `36.0` (`15000` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"flappy_multi_seed","level_id":"suite-5seeds","rng_seed":0,"actions":[...]}
```
- **Actions**: List of integers `0` (coast) or `1` (flap) concatenated across the 5-seed suite.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
