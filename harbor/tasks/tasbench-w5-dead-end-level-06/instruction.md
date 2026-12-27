# Dead End Maze: level_06 (seed 0)

Minimize `Moves (minimum moves to reach exit, lower is better)` on Dead End Maze level `level_06` (seed 0) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-dead-end-level-06` | `ext_js_dead_end` / `level_06` (seed `0`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_dead_end/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Moves (minimum moves to reach exit, lower is better)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `200.0` (`dead_end_greedy_baseline`) -> `38` (`38` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_dead_end","level_id":"level_06","rng_seed":0,"actions":[...]}
```
- **Actions**: Directional step tokens (`up`, `down`, `left`, `right`) per turn.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
