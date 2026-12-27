# ext_py_ctkano_tictactoe (ttt_x_center_o_edge)

Solve/optimize ext_py_ctkano_tictactoe scenario `ttt_x_center_o_edge` to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-py5-ctkano-tictactoe-ttt-x-center-o-edge` | `ext_py_ctkano_tictactoe` / `ttt_x_center_o_edge_tas_solver` (seed `1003`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_ctkano_tictactoe/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `ttt_match_score (win=1000+max(0,9-moves), draw=500, loss=max(0,100+moves))` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `500.0` (`baseline_greedy_1ply`) -> `1002` (`7` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_ctkano_tictactoe","level_id":"ttt_x_center_o_edge_tas_solver","rng_seed":1003,"actions":[...]}
```
- **Actions**: Move tokens encoding mark and `(row, col)` coordinates.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
