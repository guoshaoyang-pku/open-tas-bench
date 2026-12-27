# Clash Perfect Micro Zero-Damage Ranged Defense

Find an exact tile + tick deployment that eliminates the bat swarm with 0 tower damage (score = 1000.0).

## Spec
- **Task / Game**: `tasbench-clash-ranged-swarm` | `clash_perfect_micro` / `ranged_vs_swarm` (seed `0`, `20 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/clash_perfect_micro.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1000.0` (`naive_bruteforce_baseline`) -> `1000.0` (`45` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"clash_perfect_micro","level_id":"ranged_vs_swarm","rng_seed":0,"actions":[...]}
```
- **Actions**: Single-element list `[{"tick": int, "card": "princess_analog", "x": int, "y": int}]` at 20 Hz.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
