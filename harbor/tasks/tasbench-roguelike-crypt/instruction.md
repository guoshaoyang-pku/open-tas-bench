# Roguelike Micro 11x9 Crypt Shortest Clear

Collect the key, survive crypt enemies, and escape in minimal turns (lower is better).

## Spec
- **Task / Game**: `tasbench-roguelike-crypt` | `roguelike_micro` / `crypt-11x9` (seed `0`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/roguelike_micro.py` (`RoguelikeMicroEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `turns` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1503.0` (`naive_key_bfs_baseline`) -> `42.0` (`42` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"roguelike_micro","level_id":"crypt-11x9","rng_seed":0,"actions":[...]}
```
- **Actions**: List of grid step directions in `{"U","D","L","R"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
