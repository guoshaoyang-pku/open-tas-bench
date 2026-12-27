# Claude Game Fresh Survival (seed 42)

Maximize survival wave score on fresh_survival (seed 42) via timed upgrades and speed boosts.

## Spec
- **Task / Game**: `tasbench-w7-js-claude-game-fresh-s42` | `ext_js_claude_game_fresh_survival` / `fresh_survival` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_claude_game/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `final_score` (higher is better); continuous score
- **Baseline / Target**: `163.0` (`baseline_balanced_nosb`) -> `389` (`5861` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_claude_game_fresh_survival","level_id":"fresh_survival","rng_seed":42,"actions":[...]}
```
- **Actions**: Timed command dicts `{"frame":tick,"op":"upgrade"|"speed_boost","type":"..."}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
