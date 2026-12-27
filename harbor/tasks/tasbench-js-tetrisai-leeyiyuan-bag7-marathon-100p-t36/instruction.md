# JS TetrisAI Line-Clear: bag7_marathon_100p_t36

Maximize lines cleared over the deterministic piece sequence. Level: `bag7_marathon_100p_t36` (seed 2026).

## Spec
- **Task / Game**: `tasbench-js-tetrisai-leeyiyuan-bag7-marathon-100p-t36` | `ext_js_tetrisai_leeyiyuan` / `bag7_marathon_100p_t36` (seed `2026`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_tetrisai_leeyiyuan/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Lines cleared (100 pieces, target >= 36)` (higher is better); continuous score
- **Baseline / Target**: `30` (`baseline_greedy_flat`) -> `37` (`427` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_tetrisai_leeyiyuan","level_id":"bag7_marathon_100p_t36","rng_seed":2026,"actions":[...]}
```
- **Actions**: List of piece commands in `{"L", "R", "ROT", "DROP"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
