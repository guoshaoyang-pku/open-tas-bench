# ext_py_stuartsul_omok (omok11_edge_pressure)

Solve/optimize ext_py_stuartsul_omok scenario `omok11_edge_pressure` to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-py5-stuartsul-omok-omok11-edge-pressure` | `ext_py_stuartsul_omok` / `omok11_edge_pressure_tas` (seed `6425`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_stuartsul_omok/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `omok_match_score (win=1000+max(0,max_plies-plies), draw=500, loss=max(0,100+plies))` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1077.0` (`baseline_greedy_depth1`) -> `1077` (`3` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_stuartsul_omok","level_id":"omok11_edge_pressure_tas","rng_seed":6425,"actions":[...]}
```
- **Actions**: Stone placement coordinates `[row, col]` per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
