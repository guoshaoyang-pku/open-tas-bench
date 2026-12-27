# Pachinko Physics: dense_burst_multiball (seed 2026122605)

Maximize `Balls won (chakker +3, tulip +1, minor +3, payout gate +15)` on Pachinko Physics level `dense_burst_multiball` (seed 2026122605) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-pachinko-dense-burst-multiball` | `ext_js_pachinko` / `dense_burst_multiball` (seed `2026122605`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_pachinko/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Balls won (chakker +3, tulip +1, minor +3, payout gate +15)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `20.0` (`baseline_fixed_dial`) -> `62` (`685` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_pachinko","level_id":"dense_burst_multiball","rng_seed":2026122605,"actions":[...]}
```
- **Actions**: Launch power/timing action tokens per ball.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
