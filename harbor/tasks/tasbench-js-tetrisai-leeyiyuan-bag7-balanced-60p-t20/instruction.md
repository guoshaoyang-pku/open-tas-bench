# JS TetrisAI Line-Clear: bag7_balanced_60p_t20

Maximize lines cleared over the deterministic piece sequence. Level: `bag7_balanced_60p_t20` (seed 1337).

## Spec
- **Task / Game**: `tasbench-js-tetrisai-leeyiyuan-bag7-balanced-60p-t20` | `ext_js_tetrisai_leeyiyuan` / `bag7_balanced_60p_t20` (seed `1337`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_tetrisai_leeyiyuan/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Lines cleared (60 pieces, target >= 20)` (higher is better); continuous score
- **Baseline / Target**: `16` (`baseline_greedy_flat`) -> `21` (`253` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_tetrisai_leeyiyuan","level_id":"bag7_balanced_60p_t20","rng_seed":1337,"actions":[...]}
```
- **Actions**: List of piece commands in `{"L", "R", "ROT", "DROP"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
