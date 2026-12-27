# Ultimate Tic-Tac-Toe: uttt_corner_mirror (seed 6703)

Maximize `uttt_match_score (win=1000+max(0,81-moves), draw=500, loss=max(0,100+moves))` on Ultimate Tic-Tac-Toe level `uttt_corner_mirror_tas_solver` (seed 6703) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-ultimate-tictactoe-uttt-corner-mirror` | `ext_py_ultimate_tictactoe` / `uttt_corner_mirror_tas_solver` (seed `6703`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_ultimate_tictactoe/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `uttt_match_score (win=1000+max(0,81-moves), draw=500, loss=max(0,100+moves))` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `130.0` (`baseline_greedy_depth1`) -> `1034` (`47` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_ultimate_tictactoe","level_id":"uttt_corner_mirror_tas_solver","rng_seed":6703,"actions":[...]}
```
- **Actions**: Macro/micro board coordinate moves per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
