# Conway's Game of Life Target Glider Synthesis

Synthesize a glider payload within the cell budget to maximize live-cell hits in the distant target zone.

## Spec
- **Task / Game**: `tasbench-game-of-life-gun` | `game_of_life_gun` / `target-glider-24x24` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/game_of_life_gun.py` (`GameOfLifeGunEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `target_cell_hits` (higher is better); continuous score
- **Baseline / Target**: `0.0` (`static_blocks_baseline`) -> `68.0` (`46` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"game_of_life_gun","level_id":"target-glider-24x24","rng_seed":42,"actions":[...]}
```
- **Actions**: List of `["place", r, c]` (within launch zone) followed by `["tick"]` commands.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
