# ext_ts_match3_cascading (match3_compact_6x6)

Solve/optimize ext_ts_match3_cascading level `match3_compact_6x6` (seed 2001) to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-js5-match3-cascading-match3-compact-6x6` | `ext_ts_match3_cascading` / `match3_compact_6x6` (seed `2001`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_match3_cascading/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `690.0` (`tas_beam_cascade_v1`) -> `870` (`7` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_match3_cascading","level_id":"match3_compact_6x6","rng_seed":2001,"actions":[...]}
```
- **Actions**: Swap coordinate actions `[r1, c1, r2, c2]` triggering cascading matches.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
