# Tatham C Bridges Logic Puzzle (7x7m2)

Solve deterministic Simon Tatham native C `bridges` puzzle (`default-7x7m2-seed42`, seed 42) to verified `status == +1`.

## Spec
- **Task / Game**: `tasbench-tatham-bridges` | `tatham-bridges` / `default-7x7m2-seed42` (seed `42`, `0.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_tatham_b4_api/bin/bridges_solve` (shared precompiled native C binary) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `precompiled_arm64_binary`
- **Metric**: `solved (1=verified)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`unsolved_empty_baseline`) -> `1.0` (`67` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"tatham-bridges","level_id":"default-7x7m2-seed42","rng_seed":42,"actions":[...]}
```
- **Actions**: List of canonical Tatham `bridges` move tokens (comma-split from `SOLVE_MOVE`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_c.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
