# Connect Four: offcenter_flank_p1 (seed 0)

Maximize `win_speed_score (win: 100-plies, draw: 0, loss: plies-100)` on Connect Four level `offcenter_flank_p1_tas` (seed 0) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-connect4-offcenter-flank-p1` | `ext_py_connect4` / `offcenter_flank_p1_tas` (seed `0`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_connect4/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `win_speed_score (win: 100-plies, draw: 0, loss: plies-100)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-92.0` (`baseline_shallow_greedy`) -> `91` (`9` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_connect4","level_id":"offcenter_flank_p1_tas","rng_seed":0,"actions":[...]}
```
- **Actions**: Zero-indexed column integers (`0..6`) per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
