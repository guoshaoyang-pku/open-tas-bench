# Grimsheet 6-Level Dungeon (seed 99)

Clear all 6 spreadsheet dungeon levels (seed 99) maximizing HP, ink, and efficiency score.

## Spec
- **Task / Game**: `tasbench-w7-js-grimsheet-s99` | `ext_js_grimsheet` / `dungeon_all_6` (seed `99`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_grimsheet/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Campaign Score = clears*1000 + hp_remaining*50 + ink_remaining*30 - turns*5 - damage*20 (higher is better; 6 levels)` (higher is better); continuous score
- **Baseline / Target**: `1010.0` (`baseline_greedy`) -> `7035` (`65` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_grimsheet","level_id":"dungeon_all_6","rng_seed":99,"actions":[...]}
```
- **Actions**: Encoded command strings `"<level>:<OP>:<payload>"` (e.g. `"01-the-corridor:MOVE:E"`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
