# Omok / Gomoku: omok11_diagonal_clash (seed 6424)

Maximize `omok_match_score (win=1000+max(0,max_plies-plies), draw=500, loss=max(0,100+plies))` on Omok / Gomoku level `omok11_diagonal_clash_tas` (seed 6424) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-stuartsul-omok-omok11-diagonal-clash` | `ext_py_stuartsul_omok` / `omok11_diagonal_clash_tas` (seed `6424`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_stuartsul_omok/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `omok_match_score (win=1000+max(0,max_plies-plies), draw=500, loss=max(0,100+plies))` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1077.0` (`baseline_greedy_depth1`) -> `1077` (`3` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_stuartsul_omok","level_id":"omok11_diagonal_clash_tas","rng_seed":6424,"actions":[...]}
```
- **Actions**: Stone placement coordinates `[row, col]` per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
