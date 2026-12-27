# iioEngine Platformer (seed 99)

Collect coins and reach the flag on iioEngine Platformer (seed 99) for maximum score.

## Spec
- **Task / Game**: `tasbench-w7-js-iioengine-platformer-s99` | `ext_js_iioengine_platformer` / `platformer_flag_coins_fast` (seed `99`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_iioengine/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Coins*1000 + speed bonus (higher is better; upstream has no gameplay RNG)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `433.0` (`builtin_autopilot`) -> `7174` (`626` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_iioengine_platformer","level_id":"platformer_flag_coins_fast","rng_seed":99,"actions":[...]}
```
- **Actions**: Per-tick integer input bitmasks (`0..63`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
