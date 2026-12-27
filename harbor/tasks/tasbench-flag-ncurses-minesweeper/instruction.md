# Flagship: ncurses Minesweeper 9x9 (9x9_m10)

Clear all 71 safe cells without detonating a mine on JoshuaS3/ncurses-minesweeper (`9x9_m10`, seed 42).

## Spec
- **Task / Game**: `tasbench-flag-ncurses-minesweeper` | `ext_ncurses_minesweeper` / `9x9_m10` (seed `42`)
- **Runtime / Portability**: `c_precompiled` / `precompiled_arm64_binary` (`in_repo:harness/adapters/ext_ncurses_minesweeper/bin/minesweeper_headless`; read-only in `tasbench-base:latest`)
- **Metric**: `safe_cells_opened` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: score `59.0` (`21` steps, `baseline_row_sweep`) -> score `71` (`96` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ncurses_minesweeper","level_id":"9x9_m10","rng_seed":42,"actions":[...]}
```
- **Actions**: Array of single-character cursor/action commands: `U`, `D`, `L`, `R`, `F` (flag), `O` (open).

## Verification
- Double-run deterministic replay in two fresh subprocesses; mismatches, illegal actions, or invalid JSON score `0.0`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_flagship.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
