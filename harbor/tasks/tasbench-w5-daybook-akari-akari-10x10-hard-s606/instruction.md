# Akari / Light Up: akari_10x10_hard_s606 (seed 606)

Minimize `Penalty-adjusted bulb placements (actions + 10000 if unsolved, lower is better)` on Akari / Light Up level `akari_10x10_hard_s606` (seed 606) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-daybook-akari-akari-10x10-hard-s606` | `ext_js_daybook_akari` / `akari_10x10_hard_s606` (seed `606`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_daybook_akari/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Penalty-adjusted bulb placements (actions + 10000 if unsolved, lower is better)` (lower is better); continuous score
- **Baseline / Target**: `10013.0` (`baseline_single_pass_forced_v1`) -> `18` (`18` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_daybook_akari","level_id":"akari_10x10_hard_s606","rng_seed":606,"actions":[...]}
```
- **Actions**: Bulb placement coordinates per step.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
