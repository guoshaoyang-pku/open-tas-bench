# 15-Puzzle Standard 4x4 IDA* Optimal Solve

Restore the scrambled 4x4 15-puzzle (seed 42) in minimal moves (lower is better).

## Spec
- **Task / Game**: `tasbench-npuzzle-4x4` | `npuzzle` / `standard-4x4` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/npuzzle.py` (`EnvNPuzzle`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Moves (lower is better)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `200.0` (`greedy_baseline`) -> `28.0` (`28` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"npuzzle","level_id":"standard-4x4","rng_seed":42,"actions":[...]}
```
- **Actions**: List of blank-slide directions in `{"U","D","L","R"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
