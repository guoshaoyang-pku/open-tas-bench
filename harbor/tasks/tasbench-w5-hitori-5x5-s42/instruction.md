# Hitori: 5x5_s42 (seed 42)

Minimize `shaded_edits (minimize cells shaded to reach valid Hitori solution)` on Hitori level `5x5_s42_tas` (seed 42) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-hitori-5x5-s42` | `ext_py_hitori` / `5x5_s42_tas` (seed `42`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_hitori/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `shaded_edits (minimize cells shaded to reach valid Hitori solution)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `6.0` (`baseline_upstream_backtrack`) -> `6` (`6` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_hitori","level_id":"5x5_s42_tas","rng_seed":42,"actions":[...]}
```
- **Actions**: Cell shade coordinates `[row, col]` per step.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
