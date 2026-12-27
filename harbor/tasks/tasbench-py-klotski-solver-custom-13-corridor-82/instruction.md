# Py Klotski Solver (4x5): custom_13_corridor_82

Slide the 2x2 General piece to the bottom exit in minimal single-unit moves (lower is better). Level: `custom_13_corridor_82` (seed 0).

## Spec
- **Task / Game**: `tasbench-py-klotski-solver-custom-13-corridor-82` | `ext_py_klotski_solver` / `custom_13_corridor_82_tas` (seed `0`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_klotski_solver/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `move_count (minimize single-unit slides to exit)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `88` (`baseline_greedy_manhattan`) -> `82` (`82` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_klotski_solver","level_id":"custom_13_corridor_82_tas","rng_seed":0,"actions":[...]}
```
- **Actions**: List of slide dicts `{"from": [r, c], "to": [r, c], "dir": "U|D|L|R"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
