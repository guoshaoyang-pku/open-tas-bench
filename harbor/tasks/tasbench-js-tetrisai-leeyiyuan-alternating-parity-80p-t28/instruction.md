# JS TetrisAI Line-Clear: alternating_parity_80p_t28

Maximize lines cleared over the deterministic piece sequence. Level: `alternating_parity_80p_t28` (seed 808).

## Spec
- **Task / Game**: `tasbench-js-tetrisai-leeyiyuan-alternating-parity-80p-t28` | `ext_js_tetrisai_leeyiyuan` / `alternating_parity_80p_t28` (seed `808`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_tetrisai_leeyiyuan/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Lines cleared (80 pieces, target >= 28)` (higher is better); continuous score
- **Baseline / Target**: `24` (`baseline_greedy_flat`) -> `27` (`341` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_tetrisai_leeyiyuan","level_id":"alternating_parity_80p_t28","rng_seed":808,"actions":[...]}
```
- **Actions**: List of piece commands in `{"L", "R", "ROT", "DROP"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
