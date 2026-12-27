# Makruk Thai Chess: endgame_thon_met_squeeze_white (seed 108)

Maximize `Outcome score (+1000 win bonus, -1000 loss penalty, 0 draw, plus ply & material margin; higher is better)` on Makruk Thai Chess level `endgame_thon_met_squeeze_white` (seed 108) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-makruk-endgame-thon-met-squeeze-white` | `ext_ts_makruk` / `endgame_thon_met_squeeze_white` (seed `108`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_makruk/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Outcome score (+1000 win bonus, -1000 loss penalty, 0 draw, plus ply & material margin; higher is better)` (higher is better); continuous score
- **Baseline / Target**: `-30.0` (`baseline_greedy_d1_v1`) -> `76` (`30` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_makruk","level_id":"endgame_thon_met_squeeze_white","rng_seed":108,"actions":[...]}
```
- **Actions**: Move strings `"<w|b>:<from>-><to>[=<promo>]"` per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
