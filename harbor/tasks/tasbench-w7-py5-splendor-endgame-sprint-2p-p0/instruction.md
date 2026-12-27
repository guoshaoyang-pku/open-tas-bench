# ext_py_splendor (endgame_sprint_2p_p0)

Solve/optimize ext_py_splendor scenario `endgame_sprint_2p_p0` to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-py5-splendor-endgame-sprint-2p-p0` | `ext_py_splendor` / `endgame_sprint_2p_p0_tas` (seed `707`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_splendor/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `win_margin_score (win: 200+15*vp_margin-rounds, draw: 15*vp_margin, loss: -200+15*vp_margin+rounds)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `257.0` (`greedy_vp_baseline`) -> `351` (`28` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_splendor","level_id":"endgame_sprint_2p_p0_tas","rng_seed":707,"actions":[...]}
```
- **Actions**: Splendor action dicts/tokens (take gems, reserve, or buy card).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
