# Abalone (BoAI): standard_default_w (seed 0)

Maximize `win_margin_score (win: 200+10*margin-plies, draw: 10*margin, loss: -200+10*margin+plies)` on Abalone (BoAI) level `standard_default_w_tas` (seed 0) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-abalone-standard-default-w` | `ext_py_abalone` / `standard_default_w_tas` (seed `0`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_abalone/` via `harbor/runtime/py_ext_wave6.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `win_margin_score (win: 200+10*margin-plies, draw: 10*margin, loss: -200+10*margin+plies)` (higher is better); continuous score
- **Baseline / Target**: `-10.0` (`baseline_greedy_d1`) -> `168` (`62` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_abalone","level_id":"standard_default_w_tas","rng_seed":0,"actions":[...]}
```
- **Actions**: JSON objects `{"ply":N,"player":"BLACK"|"WHITE","role":...,"move":"...","kind":...,"ejected":bool}` per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
