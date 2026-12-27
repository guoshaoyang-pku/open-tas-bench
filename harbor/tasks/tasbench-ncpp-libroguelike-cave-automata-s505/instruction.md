# Libroguelike C99 cave_automata_s505

Reach the goal tile with maximal navigation efficiency score (`600 - steps`) on 60x28 cellular automata cave (`cave_automata_s505`) in source-compiled C99 `libroguelike`.

## Spec
- **Task / Game**: `tasbench-ncpp-libroguelike-cave-automata-s505` | `ext_c_libroguelike` / `cave_automata_s505` (seed `505`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_libroguelike/` (compiled on demand from vendored C source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled` (`c_source_compiled`)
- **Metric**: `nav_efficiency_score (max_steps - steps if solved, else 0)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`ext_c_libroguelike_baseline_greedy_manhattan`) -> `491` (`109` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_libroguelike","level_id":"cave_automata_s505","rng_seed":505,"actions":[...]}
```
- **Actions**: List of cardinal move strings (`"N"`, `"S"`, `"E"`, `"W"`) navigating from start to goal in source-compiled C99 `libroguelike`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_cpp.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
