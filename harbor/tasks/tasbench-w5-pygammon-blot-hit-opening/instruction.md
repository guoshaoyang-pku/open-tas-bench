# PyGammon: blot_hit_opening (seed 707)

Maximize `pygammon_margin_score (win: 200+10*opp_left-turns, loss: -200-10*own_left+turns)` on PyGammon level `blot_hit_opening_tas` (seed 707) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-pygammon-blot-hit-opening` | `ext_py_pygammon` / `blot_hit_opening_tas` (seed `707`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_pygammon/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `pygammon_margin_score (win: 200+10*opp_left-turns, loss: -200-10*own_left+turns)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-308.0` (`baseline_greedy_pip`) -> `171` (`99` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_pygammon","level_id":"blot_hit_opening_tas","rng_seed":707,"actions":[...]}
```
- **Actions**: Backgammon move tokens for the PyGammon engine.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
