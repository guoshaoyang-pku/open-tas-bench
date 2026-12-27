# Roadster Stunt (backflip)

Maximize stunt trick and landing score on Roadster backflip.

## Spec
- **Task / Game**: `tasbench-w7-js-roadster-backflip` | `ext_js_roadster` / `backflip` (seed `0`, `240 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_roadster/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `stunt_score` (higher is better); continuous score
- **Baseline / Target**: `4772.0` (`baseline_autopilot_clean`) -> `34380` (`9814` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_roadster","level_id":"backflip","rng_seed":0,"actions":[...]}
```
- **Actions**: Per-tick quantized 4-field strings `"<steer>:<gas>:<brake>:<boost>"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
