# Pachinko Physics: precision_gauntlet_fever (seed 2026122608)

Maximize `Balls won (chakker +3, tulip +1, minor +3, payout gate +15)` on Pachinko Physics level `precision_gauntlet_fever` (seed 2026122608) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-pachinko-precision-gauntlet-fever` | `ext_js_pachinko` / `precision_gauntlet_fever` (seed `2026122608`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_pachinko/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Balls won (chakker +3, tulip +1, minor +3, payout gate +15)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `49.0` (`baseline_fixed_dial`) -> `180` (`1436` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_pachinko","level_id":"precision_gauntlet_fever","rng_seed":2026122608,"actions":[...]}
```
- **Actions**: Launch power/timing action tokens per ball.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
