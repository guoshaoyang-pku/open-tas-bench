# JS TS-Tetris 300-Piece Guideline: classic_300p (seed 1337)

Maximize guideline Tetris score (B2B/combo/T-spin/PC) over 300 pieces. Level: `classic_300p` (seed 1337).

## Spec
- **Task / Game**: `tasbench-js-ts-tetris-classic-300p-s1337` | `ext_js_ts_tetris` / `classic_300p` (seed `1337`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_ts_tetris/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `final_score (ts-tetris classic guideline score with B2B/combo/T-spin/PC, higher is better)` (higher is better); continuous score
- **Baseline / Target**: `108098` (`baseline_greedy_1ply`) -> `474665` (`2192` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_ts_tetris","level_id":"classic_300p","rng_seed":1337,"actions":[...]}
```
- **Actions**: List of input tokens in `{"L","R","W","C","H","K","D","S","T","N"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
