# Claude Game Prestige Wave 10 (seed 42)

Clear wave 10 on prestige_wave10 (seed 42) in minimum ticks.

## Spec
- **Task / Game**: `tasbench-w7-js-claude-game-prestige-s42` | `ext_js_claude_game_prestige_wave10` / `prestige_wave10` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_claude_game/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `frames_to_clear` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `10788.0` (`baseline_balanced_nosb`) -> `10259` (`10259` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_claude_game_prestige_wave10","level_id":"prestige_wave10","rng_seed":42,"actions":[...]}
```
- **Actions**: Timed command dicts `{"frame":tick,"op":"upgrade"|"speed_boost","type":"..."}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
