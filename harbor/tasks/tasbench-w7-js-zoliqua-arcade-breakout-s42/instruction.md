# ZoliQua Arcade Breakout (seed 42)

Maximize 3-level Breakout score on ZoliQua Arcade (seed 42).

## Spec
- **Task / Game**: `tasbench-w7-js-zoliqua-arcade-breakout-s42` | `ext_js_zoliqua_arcade_breakout` / `breakout_3levels_0death_fast` (seed `42`, `120 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_zoliqua_arcade/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score (higher is better; target 3 levels cleared, 0 deaths)` (higher is better); continuous score
- **Baseline / Target**: `5250.0` (`builtin_autopilot`) -> `5350` (`28800` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_zoliqua_arcade_breakout","level_id":"breakout_3levels_0death_fast","rng_seed":42,"actions":[...]}
```
- **Actions**: Per-tick integer paddle control codes (`0..15`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
