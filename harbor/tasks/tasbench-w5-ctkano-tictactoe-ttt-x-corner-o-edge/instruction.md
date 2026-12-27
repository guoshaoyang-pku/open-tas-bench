# Tic-Tac-Toe (CTKano): ttt_x_corner_o_edge (seed 1005)

Maximize `ttt_match_score (win=1000+max(0,9-moves), draw=500, loss=max(0,100+moves))` on Tic-Tac-Toe (CTKano) level `ttt_x_corner_o_edge_tas_solver` (seed 1005) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-ctkano-tictactoe-ttt-x-corner-o-edge` | `ext_py_ctkano_tictactoe` / `ttt_x_corner_o_edge_tas_solver` (seed `1005`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_ctkano_tictactoe/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `ttt_match_score (win=1000+max(0,9-moves), draw=500, loss=max(0,100+moves))` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `108.0` (`baseline_greedy_1ply`) -> `1002` (`7` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_ctkano_tictactoe","level_id":"ttt_x_corner_o_edge_tas_solver","rng_seed":1005,"actions":[...]}
```
- **Actions**: Move tokens encoding mark and `(row, col)` coordinates.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
