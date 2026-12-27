# JS Universal Picross 20x20 Cthulhu Min-Stroke

Paint the exact 20x20 `cthulhu_20x20` Picross solution in minimal strokes (`10000 - strokes`).

## Spec
- **Task / Game**: `tasbench-js-universal-picross-20x20` | `ext_js_universal_picross` / `cthulhu_20x20` (seed `107`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_universal_picross/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Zero-mistake stroke-optimal score (10000 - strokes when solved with 0 mistakes; higher is better)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `9913` (`baseline_line_logic`) -> `9941` (`59` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_universal_picross","level_id":"cthulhu_20x20","rng_seed":107,"actions":[...]}
```
- **Actions**: List of paint strokes `"H r c1 c2"`, `"V c r1 r2"`, or `"F r c"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
