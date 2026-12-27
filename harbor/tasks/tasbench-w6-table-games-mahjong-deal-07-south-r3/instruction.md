# Mahjong (table_games): mahjong_deal_07_south_r3 (seed 707)

Maximize `Seat 0 round net score (+1000 win bonus + hand points on win, 0 on exhaustive draw, -hand points on opponent win, extra -250 on deal-in; higher is better)` on Mahjong (table_games) level `mahjong_deal_07_south_r3` (seed 707) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-table-games-mahjong-deal-07-south-r3` | `ext_js_table_games` / `mahjong_deal_07_south_r3` (seed `707`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_table_games/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Seat 0 round net score (+1000 win bonus + hand points on win, 0 on exhaustive draw, -hand points on opponent win, extra -250 on deal-in; higher is better)` (higher is better); continuous score
- **Baseline / Target**: `-14.0` (`baseline_naive_discard_v1`) -> `1012` (`17` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_table_games","level_id":"mahjong_deal_07_south_r3","rng_seed":707,"actions":[...]}
```
- **Actions**: Seat-0 Mahjong decision strings `"t<turn>:discard:<tile>"` or `"t<turn>:claim_<pong|chow>:<tile>:<yes|no>"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
