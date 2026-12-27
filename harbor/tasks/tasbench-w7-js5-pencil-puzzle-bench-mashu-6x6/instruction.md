# ext_js_pencil_puzzle_bench (mashu_6x6)

Solve/optimize ext_js_pencil_puzzle_bench level `mashu_6x6` (seed 0) to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-js5-pencil-puzzle-bench-mashu-6x6` | `ext_js_pencil_puzzle_bench` / `mashu_6x6` (seed `0`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_pencil_puzzle_bench/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Verified solve score (10000 - actions when pzpr.js check().complete is true; higher is better)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`baseline_local_deduction`) -> `9970` (`30` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_pencil_puzzle_bench","level_id":"mashu_6x6","rng_seed":0,"actions":[...]}
```
- **Actions**: Pencil-puzzle edit actions verified by `pzpr.js`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
