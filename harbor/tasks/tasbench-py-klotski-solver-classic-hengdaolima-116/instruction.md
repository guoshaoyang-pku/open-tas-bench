# Py Klotski Solver (4x5): classic_hengdaolima_116

Slide the 2x2 General piece to the bottom exit in minimal single-unit moves (lower is better). Level: `classic_hengdaolima_116` (seed 0).

## Spec
- **Task / Game**: `tasbench-py-klotski-solver-classic-hengdaolima-116` | `ext_py_klotski_solver` / `classic_hengdaolima_116_tas` (seed `0`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_klotski_solver/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `move_count (minimize single-unit slides to exit)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `140` (`baseline_greedy_manhattan`) -> `116` (`116` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_klotski_solver","level_id":"classic_hengdaolima_116_tas","rng_seed":0,"actions":[...]}
```
- **Actions**: List of slide dicts `{"from": [r, c], "to": [r, c], "dir": "U|D|L|R"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
