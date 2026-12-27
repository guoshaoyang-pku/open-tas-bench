# Three.js Breakout: campaign_3levels (seed 99)

Maximize `score` on Three.js Breakout level `campaign_3levels` (seed 99) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-scenoco-three-breakout-campaign-3levels-s99` | `ext_js_scenoco_three_breakout` / `campaign_3levels` (seed `99`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_scenoco_three_breakout/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); continuous score
- **Baseline / Target**: `250.0` (`baseline_reactive`) -> `10350` (`5837` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_scenoco_three_breakout","level_id":"campaign_3levels","rng_seed":99,"actions":[...]}
```
- **Actions**: Per-frame paddle control tokens.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
