# JoshuaS3/ncurses-minesweeper — Expert Hard Multi-Seed Suite (`ext_ncurses_minesweeper_hard`)

- **Upstream**: https://github.com/JoshuaS3/ncurses-minesweeper
- **License**: MIT
- **Pinned commit**: `48085a200e5ba1b0431b64474d1c19da5226db1d`
- **Reused adapter (read-only)**: `harness/adapters/ext_ncurses_minesweeper/` (`bin/minesweeper_headless`)
- **Runtime**: Native C (`clang -O2 -std=c11`), upstream `src/game/*.c` compiled unmodified with `shim/ncurses.h` (no ncurses GUI dependency).

## Hard Configuration
- **Board**: Classic Expert **`30x16`** with **`99` mines** (`480` total cells, **`381` safe cells**, **`20.625%`** mine density — up from Beginner `9x9` / `10` mines / `12.3%`).
- **Seeds**: 5-seed stress suite `[1, 7, 13, 42, 99]`.
- **Agents**:
  - `baseline_row_sweep`: opens center `(15, 8)`, then sweeps unopened cells row-by-row.
  - `scripted_deductive_solver`: public-state deductive solver (single-cell flag/open rules, pairwise subset constraint deduction, deterministic lowest-risk fallback guess when no guaranteed move exists). Never reads hidden `is_bomb` flags.
- **Anti-saturation / honest failure reporting**: losses on forced guesses or risk states are recorded honestly as `status: "Kaboom"`, `solved: false`, `won: false`.
- **Metric**: `safe_cells_opened` (`higher_is_better: true`, max `381` per seed).

## Verify
```bash
python3 harness/adapters/ext_ncurses_minesweeper_hard/run_and_verify.py
python3 scripts/validate_submission.py
```
