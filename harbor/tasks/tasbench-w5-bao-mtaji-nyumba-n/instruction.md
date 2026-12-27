# Bao: mtaji_nyumba_n (seed 404)

Maximize `win_margin_score (win: 200+8*margin-plies, draw: 8*margin, loss: -200+8*margin+plies)` on Bao level `mtaji_nyumba_n_tas` (seed 404) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-bao-mtaji-nyumba-n` | `ext_py_bao` / `mtaji_nyumba_n_tas` (seed `404`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_bao/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `win_margin_score (win: 200+8*margin-plies, draw: 8*margin, loss: -200+8*margin+plies)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-380.0` (`baseline_greedy_capture`) -> `423` (`17` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_bao","level_id":"mtaji_nyumba_n_tas","rng_seed":404,"actions":[...]}
```
- **Actions**: Integer move indices into the legal Bao move list per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
