# Minesweeper (Amey): intermediate_s303 (seed 303)

Maximize `safe_cells_opened (higher_is_better)` on Minesweeper (Amey) level `intermediate_s303_tas_csp_backtrack` (seed 303) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-amey-minesweeper-intermediate-s303` | `ext_js_amey_minesweeper` / `intermediate_s303_tas_csp_backtrack` (seed `303`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_amey_minesweeper/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `safe_cells_opened (higher_is_better)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `34.0` (`baseline_single_cell`) -> `216` (`140` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_amey_minesweeper","level_id":"intermediate_s303_tas_csp_backtrack","rng_seed":303,"actions":[...]}
```
- **Actions**: Cell reveal/chord actions `[row, col]` per step.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
