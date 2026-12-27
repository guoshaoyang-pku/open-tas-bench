# Minesolve C11 beginner_dense_s303

Reveal all `66` safe cells without hitting a mine on 9x9 dense (15 mines) (`beginner_dense_s303`) in source-compiled C11 `minesolve`.

## Spec
- **Task / Game**: `tasbench-ncpp-minesolve-beginner-dense-s303` | `ext_c_minesolve` / `beginner_dense_s303` (seed `303`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_minesolve/` (compiled on demand from vendored C source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled` (`c_source_compiled`)
- **Metric**: `safe_cells_revealed (higher is better)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `55.0` (`baseline_local_rules`) -> `66` (`28` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_minesolve","level_id":"beginner_dense_s303","rng_seed":303,"actions":[...]}
```
- **Actions**: List of cell reveal coordinate strings `"<row>,<col>"` verified via source-compiled C11 `minesolve`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_cpp.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
