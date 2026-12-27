# Pencil Puzzle Bench (pzpr): nurikabe_5x5 (seed 0)

Maximize `Verified solve score (10000 - actions when pzpr.js check().complete is true; higher is better)` on Pencil Puzzle Bench (pzpr) level `nurikabe_5x5` (seed 0) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-pencil-puzzle-bench-nurikabe-5x5` | `ext_js_pencil_puzzle_bench` / `nurikabe_5x5` (seed `0`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_pencil_puzzle_bench/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Verified solve score (10000 - actions when pzpr.js check().complete is true; higher is better)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`baseline_local_deduction`) -> `9986` (`14` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_pencil_puzzle_bench","level_id":"nurikabe_5x5","rng_seed":0,"actions":[...]}
```
- **Actions**: Pencil-puzzle edit actions verified by `pzpr.js`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
