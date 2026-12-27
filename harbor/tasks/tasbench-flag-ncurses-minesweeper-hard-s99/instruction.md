# Flagship: ncurses Minesweeper Expert 30x16 (30x16_m99, seed 99)

Maximize safe cells opened (out of 381) on Expert 30x16 (99 mines) JoshuaS3/ncurses-minesweeper (`30x16_m99`, seed 99).

## Spec
- **Task / Game**: `tasbench-flag-ncurses-minesweeper-hard-s99` | `ext_ncurses_minesweeper_hard` / `30x16_m99` (seed `99`)
- **Runtime / Portability**: `c_precompiled` / `precompiled_arm64_binary` (`in_repo:harness/adapters/ext_ncurses_minesweeper/bin/minesweeper_headless`; read-only in `tasbench-base:latest`)
- **Metric**: `safe_cells_opened` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: score `81.0` (`65` steps, `baseline_row_sweep`) -> score `381` (`1229` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ncurses_minesweeper_hard","level_id":"30x16_m99","rng_seed":99,"actions":[...]}
```
- **Actions**: Array of single-character cursor/action commands: `U`, `D`, `L`, `R`, `F` (flag), `O` (open).

## Verification
- Double-run deterministic replay in two fresh subprocesses; mismatches, illegal actions, or invalid JSON score `0.0`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_flagship.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
