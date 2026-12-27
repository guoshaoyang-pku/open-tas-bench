# Take 6 (6 nimmt!): take6_6p_endure_s9001 (seed 9001)

Minimize `Bullhead Points` on Take 6 (6 nimmt!) level `take6_6p_endure_s9001` (seed 9001) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-take6-take6-6p-endure-s9001` | `ext_ts_take6` / `take6_6p_endure_s9001` (seed `9001`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_take6/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Bullhead Points` (lower is better); continuous score
- **Baseline / Target**: `77.0` (`baseline_naive_lowest_v1`) -> `23` (`43` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_take6","level_id":"take6_6p_endure_s9001","rng_seed":9001,"actions":[...]}
```
- **Actions**: Seat-0 decision strings `"choose:c<card_num>"` or `"place:r<row_idx>"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
