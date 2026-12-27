# JS Rusheng Nonogram: easy_5x5_b

Solve the Nonogram puzzle with zero mistakes in minimal strokes (`10000 - strokes`). Level: `easy_5x5_b` (seed 102).

## Spec
- **Task / Game**: `tasbench-js-rusheng-nonogram-easy-5x5-b` | `ext_js_rusheng_nonogram` / `easy_5x5_b` (seed `102`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_rusheng_nonogram/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Zero-mistake stroke-optimal score (10000 - strokes when solved with 0 mistakes; higher is better)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `9992` (`baseline_row_runs`) -> `9993` (`7` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_rusheng_nonogram","level_id":"easy_5x5_b","rng_seed":102,"actions":[...]}
```
- **Actions**: List of paint stroke strings `"H r c1 c2"`, `"V c r1 r2"`, or `"F r c"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
