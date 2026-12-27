# Skyscrapers C99 6X6 Hard CSP

Solve Skyscrapers puzzle `6x6_full_clues_hard` with minimal expanded search nodes (lower is better) in source-compiled C99 `skyscrapers`.

## Spec
- **Task / Game**: `tasbench-c-skyscrapers-6x6-hard` | `ext_c_skyscrapers` / `6x6_full_clues_hard` (seed `0`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_skyscrapers/` (compiled from vendored C source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled`
- **Metric**: `nodes_expanded (lower is better; unsolved penalized)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1250000.0` (`naive_backtrack_baseline`) -> `6` (`6` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_skyscrapers","level_id":"6x6_full_clues_hard","rng_seed":0,"actions":[...]}
```
- **Actions**: List of grid assignment tokens `"<row>,<col>=<height>"` verified via source-compiled C99 `skyscrapers`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_c.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
