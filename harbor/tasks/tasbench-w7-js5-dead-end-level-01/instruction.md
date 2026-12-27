# ext_js_dead_end (level_01)

Solve/optimize ext_js_dead_end level `level_01` (seed 0) to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-js5-dead-end-level-01` | `ext_js_dead_end` / `level_01` (seed `0`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_dead_end/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Moves (minimum moves to reach exit, lower is better)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `32.0` (`dead_end_greedy_baseline`) -> `14` (`14` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_dead_end","level_id":"level_01","rng_seed":0,"actions":[...]}
```
- **Actions**: Directional step tokens (`up`, `down`, `left`, `right`) per turn.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
