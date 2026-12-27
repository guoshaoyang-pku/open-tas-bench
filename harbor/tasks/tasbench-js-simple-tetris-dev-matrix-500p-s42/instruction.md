# JS Simple Tetris 500-Piece: dev_matrix_500p (seed 42)

Maximize classic Tetris line-clear score over 500 pieces. Level: `dev_matrix_500p` (seed 42).

## Spec
- **Task / Game**: `tasbench-js-simple-tetris-dev-matrix-500p-s42` | `ext_js_simple_tetris` / `dev_matrix_500p` (seed `42`, `25 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_simple_tetris/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `final_score (classic [0,40,100,300,1200] line-clear score, higher is better)` (higher is better); continuous score
- **Baseline / Target**: `10320` (`baseline_greedy_1ply`) -> `54640` (`12156` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_simple_tetris","level_id":"dev_matrix_500p","rng_seed":42,"actions":[...]}
```
- **Actions**: List of single-char input tokens in `{"L","R","U","D","T","K","W","S","H"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
