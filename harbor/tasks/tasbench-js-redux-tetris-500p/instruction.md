# JS Redux-Tetris 500-Piece Score Marathon

Maximize marathon score over 500 pieces on the deterministic `ext_js_redux_tetris` reducer (seed 42).

## Spec
- **Task / Game**: `tasbench-js-redux-tetris-500p` | `ext_js_redux_tetris` / `marathon_500p` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_redux_tetris/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `final_score (25^k line-clear bonus + 1/slow-tick, higher is better)` (higher is better); continuous score
- **Baseline / Target**: `6065` (`baseline_greedy_1ply`) -> `14096349` (`15257` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_redux_tetris","level_id":"marathon_500p","rng_seed":42,"actions":[...]}
```
- **Actions**: List of tokens in `{"T" (tick), "L", "R", "U" (rotate), "D" (drop)}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
