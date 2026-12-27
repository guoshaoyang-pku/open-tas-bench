# Py Klotski (aschmied): hard_03_zhi_hui_ruo_ding

Slide the 2x2 target block to the bottom-center exit in minimal moves (lower is better). Level: `hard_03_zhi_hui_ruo_ding` (seed 42).

## Spec
- **Task / Game**: `tasbench-py-aschmied-klotski-hard-03-zhi-hui-ruo-ding` | `ext_py_aschmied_klotski` / `hard_03_zhi_hui_ruo_ding` (seed `42`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_aschmied_klotski/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `moves_to_solve` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `170` (`baseline_greedy_dfs`) -> `100` (`100` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_aschmied_klotski","level_id":"hard_03_zhi_hui_ruo_ding","rng_seed":42,"actions":[...]}
```
- **Actions**: List of piece-slide strings `"p<id>:<U|D|L|R>"` on the 4x5 Klotski board.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
