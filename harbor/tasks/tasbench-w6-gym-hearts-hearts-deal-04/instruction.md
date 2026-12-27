# Hearts (OpenAI-Gym): hearts_deal_04 (seed 6604)

Minimize `hearts_penalty_points (lower is better; 0-26 per round; solved = lowest/tied-lowest score)` on Hearts (OpenAI-Gym) level `hearts_deal_04_tas_solver` (seed 6604) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-gym-hearts-hearts-deal-04` | `ext_py_gym_hearts` / `hearts_deal_04_tas_solver` (seed `6604`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_gym_hearts/` via `harbor/runtime/py_ext_wave6.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `hearts_penalty_points (lower is better; 0-26 per round; solved = lowest/tied-lowest score)` (lower is better); continuous score
- **Baseline / Target**: `24.0` (`baseline_random_legal`) -> `11` (`56` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_gym_hearts","level_id":"hearts_deal_04_tas_solver","rng_seed":6604,"actions":[...]}
```
- **Actions**: JSON objects for `PassCards` (`pass_cards`: 3 cards) and `PlayTrick` (`card`: legal card string).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
