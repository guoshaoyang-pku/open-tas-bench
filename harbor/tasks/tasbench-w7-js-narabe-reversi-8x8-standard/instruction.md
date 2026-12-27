# Narabe (reversi_8x8_standard)

Outplay the opponent in Narabe reversi_8x8_standard maximizing win-speed score.

## Spec
- **Task / Game**: `tasbench-w7-js-narabe-reversi-8x8-standard` | `ext_js_narabe` / `reversi_8x8_standard_tas_id_alphabeta` (seed `0`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_narabe/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `win_speed_score (win: 200-plies, draw: 0, loss: plies-200)` (higher is better); continuous score
- **Baseline / Target**: `-140.0` (`baseline_greedy_d1`) -> `140` (`60` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_narabe","level_id":"reversi_8x8_standard_tas_id_alphabeta","rng_seed":0,"actions":[...]}
```
- **Actions**: List of ply dicts `{"ply":k,"player":"black"|"white","move":{"kind":"place"|"move"|"pass",...},"key":"..."}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
