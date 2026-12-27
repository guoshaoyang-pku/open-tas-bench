# ext_py_cribbage (seed_101)

Solve/optimize ext_py_cribbage scenario `seed_101` to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-py5-cribbage-seed-101` | `ext_py_cribbage` / `seed_101_tas` (seed `101`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_cribbage/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `cribbage_margin_score (final_own_score - final_opp_score; first to 121 wins)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-27.0` (`baseline_first_legal`) -> `17` (`90` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_cribbage","level_id":"seed_101_tas","rng_seed":101,"actions":[...]}
```
- **Actions**: Cribbage discard/pegging action tokens matching the engine action protocol.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
