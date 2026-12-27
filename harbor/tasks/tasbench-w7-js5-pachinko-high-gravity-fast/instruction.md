# ext_js_pachinko (high_gravity_fast)

Solve/optimize ext_js_pachinko level `high_gravity_fast` (seed 2026122603) to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-js5-pachinko-high-gravity-fast` | `ext_js_pachinko` / `high_gravity_fast` (seed `2026122603`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_pachinko/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Balls won (chakker +3, tulip +1, minor +3, payout gate +15)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `17.0` (`baseline_fixed_dial`) -> `59` (`1075` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_pachinko","level_id":"high_gravity_fast","rng_seed":2026122603,"actions":[...]}
```
- **Actions**: Launch power/timing action tokens per ball.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
