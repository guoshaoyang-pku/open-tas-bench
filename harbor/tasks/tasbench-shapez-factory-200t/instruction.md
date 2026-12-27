# Shapez Micro 200-Tick Factory Throughput

Build a high-throughput cutting/rotation pipeline to maximize HALF_N shapes delivered in 200 ticks.

## Spec
- **Task / Game**: `tasbench-shapez-factory-200t` | `shapez_micro` / `factory-200t` (seed `0`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/shapez_micro.py` (`EnvShapezMicro`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Target shapes delivered (higher is better)` (higher is better); continuous score
- **Baseline / Target**: `96.0` (`naive_route_baseline`) -> `368.0` (`200` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"shapez_micro","level_id":"factory-200t","rng_seed":0,"actions":[...]}
```
- **Actions**: List of `"BUILD:<BELT|CUTTER|ROTATOR|MERGER>:<x>:<y>:<N|E|S|W>"` or `"TICK"` commands.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
