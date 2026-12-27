# Splendor: seed_202_2p_p0 (seed 202)

Maximize `win_margin_score (win: 200+15*vp_margin-rounds, draw: 15*vp_margin, loss: -200+15*vp_margin+rounds)` on Splendor level `seed_202_2p_p0_tas` (seed 202) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-splendor-seed-202-2p-p0` | `ext_py_splendor` / `seed_202_2p_p0_tas` (seed `202`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_splendor/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `win_margin_score (win: 200+15*vp_margin-rounds, draw: 15*vp_margin, loss: -200+15*vp_margin+rounds)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-276.0` (`greedy_vp_baseline`) -> `200` (`120` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_splendor","level_id":"seed_202_2p_p0_tas","rng_seed":202,"actions":[...]}
```
- **Actions**: Splendor action dicts/tokens (take gems, reserve, or buy card).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
