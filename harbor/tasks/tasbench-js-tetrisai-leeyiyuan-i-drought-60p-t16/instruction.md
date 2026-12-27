# JS TetrisAI Line-Clear: i_drought_60p_t16

Maximize lines cleared over the deterministic piece sequence. Level: `i_drought_60p_t16` (seed 99).

## Spec
- **Task / Game**: `tasbench-js-tetrisai-leeyiyuan-i-drought-60p-t16` | `ext_js_tetrisai_leeyiyuan` / `i_drought_60p_t16` (seed `99`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_tetrisai_leeyiyuan/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Lines cleared (60 pieces, target >= 16)` (higher is better); continuous score
- **Baseline / Target**: `18` (`baseline_greedy_flat`) -> `22` (`260` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_tetrisai_leeyiyuan","level_id":"i_drought_60p_t16","rng_seed":99,"actions":[...]}
```
- **Actions**: List of piece commands in `{"L", "R", "ROT", "DROP"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
