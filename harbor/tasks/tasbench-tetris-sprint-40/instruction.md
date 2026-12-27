# Tetris 40-Line Sprint Placement Optimization

Maximize 7-bag Tetris sprint score and clear 40 lines cleanly without topping out (seed 42).

## Spec
- **Task / Game**: `tasbench-tetris-sprint-40` | `tetris` / `sprint-40` (seed `42`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/tetris.py` (`TetrisEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); continuous score
- **Baseline / Target**: `242.0` (`baseline_agent`) -> `15256.0` (`416` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"tetris","level_id":"sprint-40","rng_seed":42,"actions":[...]}
```
- **Actions**: List of input tokens in `{"left", "right", "rot_cw", "rot_ccw", "soft_drop", "hard_drop", "hold", "noop"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
