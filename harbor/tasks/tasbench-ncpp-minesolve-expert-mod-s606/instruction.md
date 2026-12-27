# Minesolve C11 expert_mod_s606

Reveal all `395` safe cells without hitting a mine on 30x16 moderate expert (85 mines) (`expert_mod_s606`) in source-compiled C11 `minesolve`.

## Spec
- **Task / Game**: `tasbench-ncpp-minesolve-expert-mod-s606` | `ext_c_minesolve` / `expert_mod_s606` (seed `606`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_minesolve/` (compiled on demand from vendored C source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled` (`c_source_compiled`)
- **Metric**: `safe_cells_revealed (higher is better)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `370.0` (`baseline_local_rules`) -> `395` (`183` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_minesolve","level_id":"expert_mod_s606","rng_seed":606,"actions":[...]}
```
- **Actions**: List of cell reveal coordinate strings `"<row>,<col>"` verified via source-compiled C11 `minesolve`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_cpp.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
