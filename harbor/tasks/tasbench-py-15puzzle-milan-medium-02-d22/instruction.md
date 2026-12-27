# Py 15-Puzzle (milan): medium_02_d22

Restore the 4x4 15-puzzle to goal order in minimal moves (lower is better). Level: `medium_02_d22` (seed 0).

## Spec
- **Task / Game**: `tasbench-py-15puzzle-milan-medium-02-d22` | `ext_py_15puzzle_milan` / `medium_02_d22` (seed `0`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_15puzzle_milan/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `moves_to_solve` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1004` (`baseline_greedy_misplaced_b1200`) -> `22` (`22` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_15puzzle_milan","level_id":"medium_02_d22","rng_seed":0,"actions":[...]}
```
- **Actions**: List of blank-slide direction strings in `{"U", "D", "L", "R"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
