# Cribbage: seed_808 (seed 808)

Maximize `cribbage_margin_score (final_own_score - final_opp_score; first to 121 wins)` on Cribbage level `seed_808_tas` (seed 808) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-cribbage-seed-808` | `ext_py_cribbage` / `seed_808_tas` (seed `808`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_cribbage/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `cribbage_margin_score (final_own_score - final_opp_score; first to 121 wins)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-38.0` (`baseline_first_legal`) -> `21` (`90` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_cribbage","level_id":"seed_808_tas","rng_seed":808,"actions":[...]}
```
- **Actions**: Cribbage discard/pegging action tokens matching the engine action protocol.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
