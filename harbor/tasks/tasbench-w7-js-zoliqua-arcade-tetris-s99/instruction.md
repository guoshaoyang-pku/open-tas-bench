# ZoliQua Arcade Tetris 40L (seed 99)

Maximize 40-line sprint score on ZoliQua Arcade Tetris (seed 99).

## Spec
- **Task / Game**: `tasbench-w7-js-zoliqua-arcade-tetris-s99` | `ext_js_zoliqua_arcade_tetris` / `tetris_40lines_sprint` (seed `99`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_zoliqua_arcade/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score (higher is better; target 40 lines cleared, 0 deaths)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `14524.0` (`builtin_autopilot`) -> `21316` (`434` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_zoliqua_arcade_tetris","level_id":"tetris_40lines_sprint","rng_seed":99,"actions":[...]}
```
- **Actions**: Action tokens `"L"`, `"R"`, `"D"`, `"SD"`, `"HD"`, `"CW"`, `"CCW"`, `"H"`, `"N"`, `"."`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
