# JS Speedy Bird 100-Pipe 60 Hz Clear

Clear 100 deterministic pipes on `ext_js_speedy_bird` (seed 42) without crashing.

## Spec
- **Task / Game**: `tasbench-js-speedy-bird-100` | `ext_js_speedy_bird` / `pipes_100_s42` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_speedy_bird/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `pipes_cleared` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0` (`speedy_bird_baseline_reactive_v1`) -> `100` (`5468` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_speedy_bird","level_id":"pipes_100_s42","rng_seed":42,"actions":[...]}
```
- **Actions**: List of scheduled flap dicts `{"tick": int, "action": "flap"}` on `ext_js_speedy_bird`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
