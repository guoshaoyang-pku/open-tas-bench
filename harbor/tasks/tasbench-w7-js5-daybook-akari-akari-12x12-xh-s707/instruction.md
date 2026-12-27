# ext_js_daybook_akari (akari_12x12_xh_s707)

Solve/optimize ext_js_daybook_akari level `akari_12x12_xh_s707` (seed 707) to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-js5-daybook-akari-akari-12x12-xh-s707` | `ext_js_daybook_akari` / `akari_12x12_xh_s707` (seed `707`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_daybook_akari/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Penalty-adjusted bulb placements (actions + 10000 if unsolved, lower is better)` (lower is better); continuous score
- **Baseline / Target**: `10009.0` (`baseline_single_pass_forced_v1`) -> `24` (`24` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_daybook_akari","level_id":"akari_12x12_xh_s707","rng_seed":707,"actions":[...]}
```
- **Actions**: Bulb placement coordinates per step.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
