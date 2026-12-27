# Protocards Cribbage: deal_s808_p (seed 808)

Maximize `cribbage_round_score (win_bonus=+100000 if player_total>opp_total, +1000*player_total, +(net_score+100))` on Protocards Cribbage level `deal_s808_p_tas_solver` (seed 808) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-relsqui-protocards-deal-s808-p` | `ext_py_relsqui_protocards` / `deal_s808_p_tas_solver` (seed `808`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_relsqui_protocards/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `cribbage_round_score (win_bonus=+100000 if player_total>opp_total, +1000*player_total, +(net_score+100))` (higher is better); continuous score
- **Baseline / Target**: `8093.0` (`baseline_greedy`) -> `8093` (`10` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_relsqui_protocards","level_id":"deal_s808_p_tas_solver","rng_seed":808,"actions":[...]}
```
- **Actions**: Card discard and play tokens matching Protocards rules.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
