# ext_py_baronet2_backgammon (seed_101)

Solve/optimize ext_py_baronet2_backgammon scenario `seed_101` to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-py5-baronet2-backgammon-seed-101` | `ext_py_baronet2_backgammon` / `seed_101_tas` (seed `101`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_baronet2_backgammon/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `backgammon_margin_score (win: 200+10*opp_left-turns, loss: -200-10*own_left+turns)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-126.0` (`baseline_greedy_pip`) -> `245` (`55` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_baronet2_backgammon","level_id":"seed_101_tas","rng_seed":101,"actions":[...]}
```
- **Actions**: Backgammon turn move sequences matching the Baronet2 engine.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
