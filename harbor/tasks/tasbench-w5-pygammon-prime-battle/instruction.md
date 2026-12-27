# PyGammon: prime_battle (seed 505)

Maximize `pygammon_margin_score (win: 200+10*opp_left-turns, loss: -200-10*own_left+turns)` on PyGammon level `prime_battle_tas` (seed 505) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-pygammon-prime-battle` | `ext_py_pygammon` / `prime_battle_tas` (seed `505`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_pygammon/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `pygammon_margin_score (win: 200+10*opp_left-turns, loss: -200-10*own_left+turns)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-292.0` (`baseline_greedy_pip`) -> `273` (`27` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_pygammon","level_id":"prime_battle_tas","rng_seed":505,"actions":[...]}
```
- **Actions**: Backgammon move tokens for the PyGammon engine.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
