# JS Golf-2D Edge-Links-2 Hole-in-One

Sink the ball on `edge-links-2` in minimal strokes (lower is better; 1 = hole-in-one).

## Spec
- **Task / Game**: `tasbench-js-golf-2d-hole2` | `ext_js_golf_2d_demo` / `edge-links-2` (seed `0`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_golf_2d_demo/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `strokes` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `8` (`baseline_aim_cup`) -> `1` (`1` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_golf_2d_demo","level_id":"edge-links-2","rng_seed":0,"actions":[...]}
```
- **Actions**: List of shot dicts `{"angle": float, "power": float}` (`0 <= power <= 1`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
