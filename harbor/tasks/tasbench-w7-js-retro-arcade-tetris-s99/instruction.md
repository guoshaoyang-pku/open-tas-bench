# Retro Arcade Tetris (seed 99)

Maximize 1500-tick Tetris score in Retro Arcade (seed 99).

## Spec
- **Task / Game**: `tasbench-w7-js-retro-arcade-tetris-s99` | `ext_js_retro_arcade` / `tetris_seed99` (seed `99`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_retro_arcade/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); continuous score
- **Baseline / Target**: `121170.0` (`retro_arcade_tetris_baseline_v1`) -> `149820` (`1500` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_retro_arcade","level_id":"tetris_seed99","rng_seed":99,"actions":[...]}
```
- **Actions**: Timestamped command strings `"<tick>:<CMD>"` (e.g. `"0:S"`, `"1:C"`, `"100:H"`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
