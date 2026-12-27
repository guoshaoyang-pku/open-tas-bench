# Match-3 Cascading: match3_l2_standard_8x8 (seed 1002)

Maximize `Score` on Match-3 Cascading level `match3_l2_standard_8x8` (seed 1002) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-match3-cascading-match3-l2-standard-8x8` | `ext_ts_match3_cascading` / `match3_l2_standard_8x8` (seed `1002`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_match3_cascading/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1500.0` (`baseline_greedy_v1`) -> `3100` (`2` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_match3_cascading","level_id":"match3_l2_standard_8x8","rng_seed":1002,"actions":[...]}
```
- **Actions**: Swap coordinate actions `[r1, c1, r2, c2]` triggering cascading matches.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
