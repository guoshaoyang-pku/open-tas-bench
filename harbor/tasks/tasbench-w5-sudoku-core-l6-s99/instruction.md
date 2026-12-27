# Sudoku Core: l6_s99 (seed 99)

Maximize `cells_placed_of_empty (clear_bonus=+1000, +1_per_valid_placement)` on Sudoku Core level `l6_s99_tas` (seed 99) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-sudoku-core-l6-s99` | `ext_js_sudoku_core` / `l6_s99_tas` (seed `99`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_sudoku_core/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `cells_placed_of_empty (clear_bonus=+1000, +1_per_valid_placement)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `10.0` (`baseline_greedy_singles`) -> `1055` (`55` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_sudoku_core","level_id":"l6_s99_tas","rng_seed":99,"actions":[...]}
```
- **Actions**: Digit placement actions `[row, col, digit]` per step.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
