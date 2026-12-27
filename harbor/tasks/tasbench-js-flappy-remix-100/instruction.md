# JS Flappy-Remix 100-Pipe Clear

Clear all 100 deterministic pipes on `ext_js_flappy_remix` (seed 42) with zero deaths.

## Spec
- **Task / Game**: `tasbench-js-flappy-remix-100` | `ext_js_flappy_remix` / `pipes_100_s42` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_flappy_remix/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `pipes_cleared` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `55` (`flappy_remix_baseline_v1`) -> `100` (`8013` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_flappy_remix","level_id":"pipes_100_s42","rng_seed":42,"actions":[...]}
```
- **Actions**: List of scheduled flap dicts `{"tick": int, "action": "flap"}` on `ext_js_flappy_remix`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
