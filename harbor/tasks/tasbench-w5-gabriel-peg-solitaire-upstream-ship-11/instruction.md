# Peg Solitaire (Gabriel): upstream_ship_11 (seed 804)

Maximize `solve_bonus_plus_pegs_removed (solve_bonus=+1000, +1_per_peg_removed)` on Peg Solitaire (Gabriel) level `upstream_ship_11_tas_solver` (seed 804) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-gabriel-peg-solitaire-upstream-ship-11` | `ext_py_gabriel_peg_solitaire` / `upstream_ship_11_tas_solver` (seed `804`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_gabriel_peg_solitaire/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `solve_bonus_plus_pegs_removed (solve_bonus=+1000, +1_per_peg_removed)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `3.0` (`baseline_greedy_first_move`) -> `1010` (`10` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_gabriel_peg_solitaire","level_id":"upstream_ship_11_tas_solver","rng_seed":804,"actions":[...]}
```
- **Actions**: Peg jump move strings `(r1,c1)->(r2,c2)` per step.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
